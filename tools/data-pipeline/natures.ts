import type {
	ARCHETYPES,
	EstimatedTrait,
	PlayerAttribute,
	PlayerNature,
	Role,
} from "@rift-legends/contracts";
import {
	NATURE_RULES,
	PLAYER_NATURES,
} from "@rift-legends/contracts/player-natures";
import { ROLES } from "@rift-legends/contracts/roles";

// Plan 40 §3, «Jugadores sin datos suficientes»: without enough games, each
// nature axis is read from the attributes that resemble it most, centered on
// the mean of the role and scaled by its spread (axes come in different
// units); the axis furthest from the mean gives the primary.

export interface ChampionTraits {
	readonly archetypes: readonly (typeof ARCHETYPES)[number][];
	readonly kit?: readonly string[] | undefined;
}

interface NatureInput {
	readonly id: string;
	readonly role: Role;
	readonly mains: readonly string[];
	readonly attributes: Readonly<Record<PlayerAttribute, number>>;
	readonly estimated?: readonly EstimatedTrait[] | undefined;
}

type Champions = ReadonlyMap<string, ChampionTraits>;

export type AxisId =
	| "resources"
	| "risk"
	| "plays"
	| "engage"
	| "damage"
	| "pool";

export interface Axis {
	readonly id: AxisId;
	/** The nature above the role mean, and the one below it if the axis has two ends. */
	readonly above: PlayerNature;
	readonly below?: PlayerNature;
	readonly read: (player: NatureInput, champions: Champions) => number;
}

/** Champion kinds (archetypes or kit) that play for plays: engage, pick, hook or dive. */
export const PLAY_KINDS: ReadonlySet<string> = new Set([
	"engage",
	"pick",
	"hook",
	"dive",
]);
/** Champion kinds that protect: peel or enchanter. */
export const PEEL_KINDS: ReadonlySet<string> = new Set(["peel", "enchanter"]);

/** Play mains count +1 and peel mains −1, on average. */
function engageLean({ mains }: NatureInput, champions: Champions) {
	if (!mains.length) return 0;
	const lean = mains.reduce((sum, id) => {
		const champion = champions.get(id);
		if (!champion) return sum;
		const kinds = [...champion.archetypes, ...(champion.kit ?? [])];
		const plays = kinds.some((kind) => PLAY_KINDS.has(kind));
		const protects = kinds.some((kind) => PEEL_KINDS.has(kind));
		return sum + Number(plays) - Number(protects);
	}, 0);
	return lean / mains.length;
}

export const AXES: readonly Axis[] = [
	{
		id: "resources",
		above: "star",
		below: "weakside",
		read: ({ attributes: a }) => (a.lanes + a.farming) / 2,
	},
	{
		id: "risk",
		above: "aggressive",
		below: "calculated",
		read: ({ attributes: a }) => 100 - a.positioning,
	},
	{
		id: "plays",
		above: "playmaker",
		below: "scaling",
		read: ({ attributes: a }) => a.roaming - a.farming,
	},
	{ id: "engage", above: "playmaker", below: "protector", read: engageLean },
	{
		id: "damage",
		above: "teamfighter",
		read: ({ attributes: a }) => a.mechanics,
	},
	{
		id: "pool",
		above: "versatile",
		below: "specialist",
		read: ({ attributes: a }) => a.versatility,
	},
];

export const existsIn = (role: Role) => (axis: Axis) =>
	[axis.above, axis.below].every(
		(nature) => !nature || NATURE_RULES[nature].roles.includes(role),
	);

const mean = (values: readonly number[]) =>
	values.reduce((sum, value) => sum + value, 0) / values.length;

export interface Candidate {
	readonly nature: PlayerNature;
	readonly lean: number;
}

/** Stronger lean first; on a tie, the first nature of the catalog. */
export const byStrength = (a: Candidate, b: Candidate) =>
	b.lean - a.lean ||
	PLAYER_NATURES.indexOf(a.nature) - PLAYER_NATURES.indexOf(b.nature);

function strongest(candidates: readonly Candidate[]): PlayerNature {
	const [best] = [...candidates].sort(byStrength);
	if (!best) throw new Error("A role without any nature axis");
	return best.nature;
}

export interface Nature {
	readonly primary: PlayerNature;
	readonly secondary?: PlayerNature;
}

/** Each axis of a role with its mean and spread over the players of that role. */
function roleScales(players: readonly NatureInput[], champions: Champions) {
	return new Map(
		ROLES.map((role) => {
			const group = players.filter((player) => player.role === role);
			const axes = AXES.filter(existsIn(role)).map((axis) => {
				const values = group.map((player) => axis.read(player, champions));
				const center = mean(values);
				const spread = Math.sqrt(
					mean(values.map((value) => (value - center) ** 2)),
				);
				return { axis, center, spread };
			});
			return [role, axes];
		}),
	);
}

/** The estimated primary of a player of `players`, from their own attributes and mains. */
function estimator(players: readonly NatureInput[], champions: Champions) {
	const scales = roleScales(players, champions);
	return (player: NatureInput): Nature => {
		const candidates = (scales.get(player.role) ?? []).flatMap(
			({ axis, center, spread }): Candidate[] => {
				const lean =
					spread > 0 ? (axis.read(player, champions) - center) / spread : 0;
				if (lean >= 0) return [{ nature: axis.above, lean }];
				return axis.below ? [{ nature: axis.below, lean: -lean }] : [];
			},
		);
		return { primary: strongest(candidates) };
	};
}

/** Fewer games in the role than this and the nature is estimated (P4). */
const MEASURED_FROM = 8;

/**
 * Each player with the nature measured from their games (`measured`, keyed
 * `player\0role`) or, with fewer than 8 games or no clear axis, the estimated
 * one, marked in `estimated` after their estimated attributes.
 */
export function assignNatures<Player extends NatureInput>(
	players: readonly Player[],
	champions: Champions,
	measured: ReadonlyMap<
		string,
		{ readonly games: number; readonly nature: Nature | undefined }
	>,
) {
	const estimate = estimator(players, champions);
	return players.map((player) => {
		const found = measured.get(`${player.id}\u0000${player.role}`);
		if (found?.nature && found.games >= MEASURED_FROM)
			return { ...player, nature: found.nature };
		const estimated: EstimatedTrait[] = [...(player.estimated ?? []), "nature"];
		return { ...player, nature: estimate(player), estimated };
	});
}
