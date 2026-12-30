import { z } from "zod";
import { isBirthDate } from "../age";
import { COUNTRY_CODES } from "../country-codes";
import { position } from "../envelope";
import {
	DEFAULT_PLAYER_PERSONALITY,
	PLAYER_PERSONALITY_IDS,
} from "../player-personalities";
import {
	checkChampionReference,
	checkDuplicates,
	checkSecondaryRoles,
} from "./content-validation";
import { PLAYER_ATTRIBUTES } from "./player-attributes";
import { natureProblem, PLAYER_NATURES } from "./player-natures";

// Draft AI of plan 07: settings per team, the decision fact and the content
// it reads. Points are fixed point (scale 10,000, plan 05).

export const PERSONALITIES = [
	"balanced",
	"meta",
	"comfort",
	"counterpick",
	"pocket",
	"architect",
	"early",
	"scaling",
	"flex",
	"star-ban",
	"pool-drain",
	"side-lane",
] as const;

const ESTIMATED_TRAITS = [
	...PLAYER_ATTRIBUTES,
	"nature",
	"personality",
] as const;
/** What a player's `estimated` can name: an attribute, the nature (plan 40) or the personality (plan 17). */
export type EstimatedTrait = (typeof ESTIMATED_TRAITS)[number];

const DIFFICULTIES = ["easy", "normal", "hard"] as const;

export const TIERS = ["S+", "S", "A", "B", "C", "D"] as const;

export const ARCHETYPES = [
	"tank",
	"engage",
	"peel",
	"poke",
	"dive",
	"pick",
	"carry",
	"hypercarry",
	"splitpush",
	"skirmish",
	"utility",
] as const;

/** Kit traits the composition tables read (#340, #448). */
const KIT_TRAITS = [
	"wombo",
	"aoe",
	"disengage",
	"enchanter",
	"siege",
	"invade",
	"farm",
	"antiheal",
	"shield",
	"shred",
	"vision",
	"duel",
	"skillshots",
	"antiDash",
	"antiAp",
	"antiAd",
	"knockupUlt",
	"projectileBlock",
	"projectiles",
	"hook",
	"competitive",
] as const;

/** Hard crowd control kinds of a kit; `targeted` is point and click. */
const CC_KINDS = ["targeted", "skillshot", "area", "knockup"] as const;

/**
 * Where a published trait comes from: game data, a named rule, an estimate or
 * a sourced manual correction.
 */
const traitSource = z.enum(["source", "rule", "estimated", "manual"]);

/**
 * Optional kit facts of a champion. A missing `kit` or `ccKinds` means the kit
 * is unknown; an empty array means it is known and has no such trait.
 */
const kitFacts = {
	kit: z
		.array(z.enum(KIT_TRAITS))
		.refine((kit) => new Set(kit).size === kit.length, "Duplicated kit trait")
		.optional(),
	ccKinds: z
		.array(z.enum(CC_KINDS))
		.refine(
			(kinds) => new Set(kinds).size === kinds.length,
			"Duplicated CC kind",
		)
		.optional(),
	/** Physical, magic and true damage in %; adds up to 100. */
	split: z
		.tuple([
			z.int().min(0).max(100),
			z.int().min(0).max(100),
			z.int().min(0).max(100),
		])
		.refine(([a, b, c]) => a + b + c === 100, "The split must add up to 100")
		.optional(),
	/**
	 * Ultimate cooldown in tenths of a second at ranks 1, 2 and 3 (levels 6, 11
	 * and 16), never longer at a higher rank (#622). Tenths because real kits
	 * have them (Kassadin 3.5 s, Teemo 0.3 s) and facts hold integers only.
	 */
	ultCooldownTenths: z
		.tuple([z.int().positive(), z.int().positive(), z.int().positive()])
		.refine(
			([a, b, c]) => a >= b && b >= c,
			"The ultimate cooldown does not grow with the rank",
		)
		.optional(),
	traitSources: z
		.strictObject({
			ccKinds: traitSource.optional(),
			split: traitSource.optional(),
			damage: traitSource.optional(),
			kit: traitSource.optional(),
			ultCooldownTenths: traitSource.optional(),
		})
		.optional(),
};

/**
 * Named rules that explain a matchup, team counter or synergy of the real
 * content (#321, plan 11). For an advantage, the reasons describe the
 * champion favored by the sign, regardless of the row's direction.
 */
const CHAMPION_REASONS = [
	// Lane counters
	"range",
	"pokeVsLowSustain",
	"sustainVsPoke",
	"earlyVsScaling",
	"mobilityVsSkillshots",
	"lockdownVsDash",
	"antiHeal",
	"shieldVsPoke",
	"shieldVsSustain",
	"tankShred",
	"resistVsDamage",
	"splitDuel",
	"tankVsBurst",
	"invadeVsFarm",
	"counterGank",
	"visionVsPick",
	"engageVsEnchanter",
	"enchanterVsPoke",
	"pokeVsEngage",
	"projectileBlock",
	// Team counters
	"assassinVsCarry",
	"disengageVsEngage",
	"peelVsDive",
	"aoeVsGrouped",
	"engageVsPoke",
	"lockdownVsCarry",
	"hookVsImmobile",
	// Synergies
	"wombo",
	"hypercarryPeel",
	"pokeSiege",
	"chainCc",
	"knockupUlt",
	"earlyDuo",
	"scalingDuo",
	"pickVision",
	"splitPressure",
	"damageMix",
	"diveTogether",
	"enchanterDiver",
	"frontToBack",
] as const;
export type ChampionReason = (typeof CHAMPION_REASONS)[number];
const reasons = z.array(z.enum(CHAMPION_REASONS)).min(1).optional();

const roles = z.enum(["top", "jungle", "mid", "bot", "support"]);

/** How well a player knows a position, out of 100 (plan 50). */
export const positionMastery = z.strictObject({
	role: roles,
	mastery: z.int().min(0).max(100),
});
export type PositionMastery = z.infer<typeof positionMastery>;
const id = z.string().min(1).max(64);

/** AI of one team. The coach decides the difficulty; without one, `difficulty`. */
const aiSettings = z.strictObject({
	personality: z.enum(PERSONALITIES),
	/** Coach strength in tenths: 0 to 50 (0.0 to 5.0). */
	coachRating: z.int().min(0).max(50).optional(),
	difficulty: z.enum(DIFFICULTIES).optional(),
});

/**
 * In the order of `series.start` teams; `null` is a human team and `"coach"`
 * takes the personality and rating from the team's coach in the content.
 */
const aiOfTeam = z.union([aiSettings, z.literal("coach")]).nullable();
export const aiPerTeam = z.tuple([aiOfTeam, aiOfTeam]);

const points = z.int();

/**
 * Why the AI took its side choice (issue #305): the same breakdown as a draft
 * decision, over the choices it could take.
 */
export const aiSideDecidedFact = {
	game: position,
	team: id,
	choice: z.enum(["blue", "red", "first", "last"]),
	total: points,
	components: z.array(z.strictObject({ key: id, points })),
	alternatives: z.array(
		z.strictObject({
			choice: z.enum(["blue", "red", "first", "last"]),
			total: points,
			/** Chance of being chosen, per 10,000. */
			chance: z.int().min(0).max(10000),
		}),
	),
};

export const aiDecidedFact = {
	game: position,
	/** Index of the step in the draft order. */
	step: position,
	team: id,
	action: z.enum(["ban", "pick"]),
	champion: id.nullable(),
	total: points,
	components: z.array(z.strictObject({ key: id, points })),
	alternatives: z.array(
		z.strictObject({
			champion: id,
			total: points,
			/** Chance of being chosen, per 10,000. */
			chance: z.int().min(0).max(10000),
		}),
	),
	/** The rival's likely answer, when the AI looks ahead. */
	reply: z.strictObject({ champion: id, points }).optional(),
};

const nationality = z
	.string()
	.refine((code) => COUNTRY_CODES.has(code))
	.optional();

/** Everything the draft AI reads (plan 07); plan 10 fills it. */
export const aiContent = z
	.strictObject({
		champions: z.array(
			z.strictObject({
				id,
				/** Proper name shared by all locales for fictional content. */
				name: z.string().min(1).max(64),
				positions: z
					.array(
						z.strictObject({
							role: roles,
							tier: z.enum(TIERS),
							/**
							 * Presence score behind the tier, fixed point 0 to 10,000
							 * (#992): sorted by quota per role (ties by id) it gives the tier.
							 * Real content only.
							 */
							power: z.int().min(0).max(10000).optional(),
						}),
					)
					.min(1),
				damage: z.enum(["physical", "magic", "mixed", "utility"]),
				archetypes: z.array(z.enum(ARCHETYPES)),
				power: z.enum(["early", "mid", "late"]),
				...kitFacts,
			}),
		),
		/** How well `champion` does against `against` in `role`, −10 to 10. */
		matchups: z.array(
			z.strictObject({
				champion: id,
				against: id,
				role: roles,
				value: z.int().min(-10).max(10),
				reasons,
			}),
		),
		/** Team counters across roles (#321): `champion` against `against`, −10 to 10. */
		counters: z
			.array(
				z.strictObject({
					champion: id,
					against: id,
					value: z.int().min(-10).max(10),
					reasons,
				}),
			)
			.optional(),
		synergies: z.array(
			z.strictObject({
				a: id,
				b: id,
				value: z.int().min(0).max(6),
				reasons,
			}),
		),
		/** Team plans; `threshold` is how many matching archetypes enable one. */
		identities: z.array(
			z.strictObject({
				id,
				archetypes: z.array(z.enum(ARCHETYPES)),
				threshold: z.int().min(1).max(5),
			}),
		),
		players: z.array(
			z.strictObject({
				id,
				team: id,
				role: roles,
				/**
				 * Positions played besides `role`, with their mastery (plan 50).
				 * Missing in careers saved before it and in players with only one.
				 */
				roles: z.array(positionMastery).min(1).optional(),
				/** Esports-style nickname shown instead of team and role. Letters of any script, digits, spaces and . _ -; 1 to 24 characters, no edge spaces. */
				handle: z
					.string()
					.regex(/^[\p{L}\p{N}](?:[\p{L}\p{N} ._-]{0,22}[\p{L}\p{N}._-])?$/u),
				nationality,
				secondNationality: nationality,
				/** `YYYY-MM-DD`, or `YYYY` when only the year is known. */
				birthDate: z
					.string()
					.refine((value) => isBirthDate(value))
					.optional(),
				sub: z.boolean().optional(),
				/** Neutral for careers from before it (#1614). */
				personality: z
					.enum(PLAYER_PERSONALITY_IDS)
					.default(DEFAULT_PLAYER_PERSONALITY),
				/** Attributes, nature or personality estimated rather than measured. */
				estimated: z.array(z.enum(ESTIMATED_TRAITS)).optional(),
				/**
				 * How the player plays (plan 40). Optional only until saved careers
				 * get theirs (#1233); every packaged player has one.
				 */
				nature: z
					.strictObject({
						primary: z.enum(PLAYER_NATURES),
						secondary: z.enum(PLAYER_NATURES).optional(),
					})
					.optional(),
				placeholder: z.literal(true).optional(),
				level: z.int().min(0).max(100),
				mains: z.array(id),
				secondary: z.array(id),
				weak: z.array(id),
			}),
		),
	})
	.superRefine((content, ctx) => {
		checkDuplicates(ctx, "champions", content.champions, (row) => row.id, "id");
		checkDuplicates(ctx, "players", content.players, (row) => row.id, "id");
		checkDuplicates(
			ctx,
			"players",
			content.players,
			(row) => row.handle.toLowerCase(),
			"handle",
		);
		checkDuplicates(
			ctx,
			"matchups",
			content.matchups,
			({ champion, against, role }) =>
				JSON.stringify([champion, against, role]),
		);
		checkDuplicates(
			ctx,
			"counters",
			content.counters ?? [],
			({ champion, against }) => JSON.stringify([champion, against]),
		);
		checkDuplicates(ctx, "synergies", content.synergies, ({ a, b }) =>
			JSON.stringify([a, b].sort()),
		);

		const champions = new Set(content.champions.map((row) => row.id));
		content.players.forEach((player, index) => {
			const problem =
				player.nature &&
				natureProblem(
					player.role,
					player.nature.primary,
					player.nature.secondary,
				);
			if (problem)
				ctx.addIssue({
					code: "custom",
					message: problem,
					path: ["players", index, "nature"],
				});
			checkSecondaryRoles(ctx, player, index);
			for (const pool of ["mains", "secondary", "weak"] as const) {
				player[pool].forEach((champion, slot) => {
					checkChampionReference(ctx, champions, champion, [
						"players",
						index,
						pool,
						slot,
					]);
				});
			}
		});
		content.matchups.forEach(({ champion, against }, index) => {
			checkChampionReference(ctx, champions, champion, [
				"matchups",
				index,
				"champion",
			]);
			checkChampionReference(ctx, champions, against, [
				"matchups",
				index,
				"against",
			]);
		});
		content.counters?.forEach(({ champion, against }, index) => {
			checkChampionReference(ctx, champions, champion, [
				"counters",
				index,
				"champion",
			]);
			checkChampionReference(ctx, champions, against, [
				"counters",
				index,
				"against",
			]);
		});
		content.synergies.forEach(({ a, b }, index) => {
			checkChampionReference(ctx, champions, a, ["synergies", index, "a"]);
			checkChampionReference(ctx, champions, b, ["synergies", index, "b"]);
		});
	});

export type AiContent = z.infer<typeof aiContent>;
/** A relation viewed from the inspected champion. Positive values favor it. */
export type ChampionRelation = {
	other: string;
	value: number;
	reasons: ChampionReason[];
} & (
	| { kind: "lane"; role: AiContent["matchups"][number]["role"] }
	| { kind: "counter" | "synergy" }
);

export type ChampionCardView = AiContent["champions"][number] & {
	cc: number;
	mobility: number;
	frontline: number;
	/** Melee or ranged (#1548): it weighs on who dies in a fight. */
	melee: boolean;
	relations: ChampionRelation[];
	/** Team plans (content identities) this champion feeds, and with which archetypes. */
	identities: { id: string; archetypes: (typeof ARCHETYPES)[number][] }[];
};
export type AiSettings = z.infer<typeof aiSettings>;
export type AiOfTeam = z.infer<typeof aiOfTeam>;
export type Personality = (typeof PERSONALITIES)[number];
