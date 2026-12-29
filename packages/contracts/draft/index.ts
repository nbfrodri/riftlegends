import { z } from "zod";
import { seriesId } from "../competition/format";
import { defineCommands, defineQueries, position } from "../envelope";
import { defineFacts } from "../facts";
import { ROLES } from "../roles";
import { staffMember } from "../staff";
import { previousStatsQueries } from "../stats-views";
import {
	aiContent,
	aiDecidedFact,
	aiPerTeam,
	aiSideDecidedFact,
	TIERS,
} from "./ai";
import {
	matchContent,
	matchEndedFact,
	matchEventFact,
	matchStartedFact,
} from "./match";
import { teamStrategy } from "./plan";

export * from "./ai";
export * from "./match";
export {
	type CompositionPlan,
	type MatchPlan,
	matchPlan,
	type TeamStrategy,
} from "./plan";
export * from "./player-natures";
export type * from "./preview";

// Catalog of plan 06: draft rules and fearless series.

const id = z.string().min(1).max(64);
const teamId = id;
const championId = id;

const SIDES = ["blue", "red"] as const;
/**
 * Split side choice (issue #305): the team with priority takes a map side or
 * a draft order (first or last pick) and the rival takes the other kind.
 */
export const SIDE_CHOICES = ["blue", "red", "first", "last"] as const;
const sideChoice = z.enum(SIDE_CHOICES);

export { ROLES };

const FORMATS = ["bo1", "bo3", "bo5"] as const;
const FEARLESS = ["hard", "soft", "off"] as const;
/** Packaged content sets: real LoL (the app) and fictional (tests only, plan 11). */
const CONTENT_SETS = ["fictional", "real"] as const;
export const contentSet = z.enum(CONTENT_SETS);
const PHASES = [
	"side",
	"bans1",
	"picks1",
	"bans2",
	"picks2",
	"roles",
	"result",
	"over",
] as const;

const side = z.enum(SIDES);
const uint32 = z
	.int()
	.min(0)
	.max(2 ** 32 - 1);
const unique = <T>(list: readonly T[]) => new Set(list).size === list.length;
const pair = <T extends z.ZodType>(item: T) => z.tuple([item, item]);

/** Champion of each role; every role once. */
const roleAssignment = z.strictObject({
	top: championId,
	jungle: championId,
	mid: championId,
	bot: championId,
	support: championId,
});

/** The raw schemas, so the season can offer the same flow to the user's series. */
export const draftCommandSchemas = {
	"series.start": z.strictObject({
		teams: pair(teamId).refine(unique, "teams must differ"),
		format: z.enum(FORMATS),
		fearless: z.enum(FEARLESS),
		timer: z.boolean(),
		pool: z.array(championId).refine(unique, "pool repeats a champion"),
		/** Root seed of the series' RNG (plan 05). */
		seed: uint32,
		/** Which teams the AI plays (plan 07). */
		ai: aiPerTeam.optional(),
		/** Content the series is played with; `fictional` when absent. */
		content: contentSet.optional(),
	}),
	"side.choose": z.strictObject({ team: teamId, choice: sideChoice }),
	"draft.ban": z.strictObject({
		team: teamId,
		champion: championId.nullable(),
	}),
	"draft.pick": z.strictObject({ team: teamId, champion: championId }),
	"draft.timeout": z.strictObject({}),
	/**
	 * The AI of the team whose turn it is acts (plan 07). `coach` is for the
	 * user's turn: the coach of their team acts in it (plan 59).
	 */
	"draft.ai": z.strictObject({ coach: z.literal(true).optional() }),
	"draft.roles": z.strictObject({ team: teamId, roles: roleAssignment }),
	/** Plays the game after the roles; its winner comes out of play (plan 08). */
	"match.play": z.strictObject({ strategy: teamStrategy.optional() }),
};
export const draftCommands = defineCommands(draftCommandSchemas);

export const draftQuerySchemas = {
	/** `team` is who looks: with soft fearless, availability depends on it. */
	"draft.view": z.strictObject({ team: teamId.optional() }),
	/** What the coach would do in the user's ban or pick; it applies nothing (plan 59). */
	"draft.advice": z.strictObject({}),
	"draft.champion": z.strictObject({
		champion: championId,
		content: contentSet.optional(),
	}),
	/**
	 * What the next game counts with (#1783): of the season's pending `series`,
	 * else of the one in play. With the user's `strategy`, also the profile of
	 * both teams once drafted.
	 */
	"match.preview": z.strictObject({
		series: seriesId.optional(),
		strategy: teamStrategy.optional(),
	}),
	/** A strategy suggestion for the only human team in the current draft. */
	"match.plan": z.strictObject({}),
	/** The facts of a played game, to replay it without simulating again. */
	"match.view": z.strictObject({ game: position }),
	/** MVP of the series and the gap of each lane in each game (Q5). */
	"series.summary": z.strictObject({}),
	/**
	 * What the setup screen offers: the teams and the champion pool (plan 09,
	 * U1). Of `content` when given, else of the session's current content.
	 */
	"series.options": z.strictObject({ content: contentSet.optional() }),
	/** Every player and team of `content`, or of the session's content (#443). */
	"content.database": z.strictObject({ content: contentSet.optional() }),
	/** The last real season's stats, outside a career (plan 42, E6). */
	...previousStatsQueries,
};
export const draftQueries = defineQueries(draftQuerySchemas);

const factCatalog = defineFacts({
	"series.started": {
		teams: pair(teamId),
		format: z.enum(FORMATS),
		fearless: z.enum(FEARLESS),
		timer: z.boolean(),
		/** Absent in an AI series, which the seed plays again (#1750). */
		pool: z.array(championId).optional(),
		seed: uint32,
		ai: aiPerTeam.optional(),
		content: contentSet.optional(),
	},
	/**
	 * `by`: the team had priority from game 1's draw or its better `seed` in a
	 * bracket (#1297), or from losing the last
	 * game, or took the `rest` its rival left.
	 */
	"side.chosen": {
		game: position,
		team: teamId,
		kind: z.enum(["side", "order"]),
		choice: sideChoice,
		by: z.enum(["draw", "seed", "loss", "rest"]),
	},
	"ai.sideDecided": aiSideDecidedFact,
	/** `first` is the team with first pick, whatever its map side. */
	"game.started": { game: position, blue: teamId, red: teamId, first: teamId },
	"draft.banned": {
		game: position,
		team: teamId,
		champion: championId.nullable(),
		timeout: z.boolean(),
	},
	"draft.picked": {
		game: position,
		team: teamId,
		champion: championId,
		timeout: z.boolean(),
	},
	"ai.decided": aiDecidedFact,
	"draft.rolesAssigned": {
		game: position,
		team: teamId,
		roles: roleAssignment,
	},
	"match.started": matchStartedFact,
	"match.event": matchEventFact,
	"match.ended": matchEndedFact,
	"game.finished": { game: position, winner: teamId },
	/** `wins` follows the order of `series.started` teams. */
	"series.finished": { winner: teamId, wins: pair(position) },
});

export const choiceKind = (choice: SideChoice) =>
	choice === "blue" || choice === "red" ? "side" : "order";

export const draftFacts = {
	schema: factCatalog.schema
		.refine(
			(fact) =>
				fact.type !== "side.chosen" || fact.kind === choiceKind(fact.choice),
			{ path: ["kind"], error: "choice and kind must agree" },
		)
		.refine(
			(fact) =>
				fact.type !== "game.started" ||
				(fact.blue !== fact.red &&
					(fact.first === fact.blue || fact.first === fact.red)),
			{ error: "first pick must belong to one of two distinct map teams" },
		),
};

const sideView = z.strictObject({
	team: teamId,
	bans: z.array(championId.nullable()),
	picks: z.array(championId),
	roles: roleAssignment.optional(),
});

/** What `draft.view` answers. */
export const draftView = z.strictObject({
	/** In a career, the assistant coach at series start (plan 58, E2). */
	assistant: z.enum(["ready", "none", "searching"]).optional(),
	game: position,
	wins: pair(position),
	phase: z.enum(PHASES),
	/** Who acts next; sides are chosen before the teams have one. */
	turn: z
		.union([
			z.strictObject({
				team: teamId,
				side,
				action: z.enum(["ban", "pick", "roles"]),
			}),
			z.strictObject({
				team: teamId,
				action: z.literal("side"),
				/** What the team may take: all four with priority, else the other kind. */
				options: z.array(sideChoice).min(1),
			}),
		])
		.nullable(),
	/** The side choices of the current game, in order: priority first. */
	choices: z.array(z.strictObject({ team: teamId, choice: sideChoice })),
	/** Why the first of `choices` has the priority: game 1's draw or seed, or the last loss (#1297). */
	priorityBy: z.enum(["draw", "seed", "loss"]),
	/** The map side with first pick, once the draft has started. */
	first: side.nullable(),
	blue: sideView,
	red: sideView,
	availability: z.array(
		z.discriminatedUnion("status", [
			z.strictObject({ champion: championId, status: z.literal("free") }),
			z.strictObject({ champion: championId, status: z.literal("banned") }),
			z.strictObject({
				champion: championId,
				status: z.enum(["picked", "fearless"]),
				team: teamId,
			}),
		]),
	),
});

/**
 * What `draft.advice` answers: up to three legal options for the user's ban or
 * pick, the coach's own choice first, each explained as `ai.decided` does.
 */
const adviceView = z.strictObject({
	game: aiDecidedFact.game,
	step: aiDecidedFact.step,
	team: aiDecidedFact.team,
	action: aiDecidedFact.action,
	/** Career only. A vacant post disables advice; outside a career the coach advises. */
	assistant: z
		.strictObject({
			name: staffMember.shape.name,
			level: z.int().min(0).max(100),
		})
		.nullish(),
	options: z
		.array(
			z.strictObject({
				champion: championId,
				total: aiDecidedFact.total,
				components: aiDecidedFact.components,
				reply: aiDecidedFact.reply,
			}),
		)
		.max(3),
});
export const draftAdvice = adviceView.refine(
	({ assistant, options }) => assistant !== null || options.length === 0,
);

/** What `series.options` answers. Teams follow the content order. */
export const seriesOptions = z.strictObject({
	/** After moves, past results can name players outside today's lineups. */
	playerNames: z
		.array(aiContent.shape.players.element.pick({ id: true, handle: true }))
		.optional(),
	season: z.number().int().positive().optional(),
	teams: z.array(
		matchContent.shape.teams.element
			.pick({
				id: true,
				name: true,
				seed: true,
				coach: true,
				league: true,
			})
			.extend({
				/** The starter of each role, for the player card (U5). */
				players: z.array(
					z.strictObject({
						id,
						role: z.enum(ROLES),
						handle: aiContent.shape.players.element.shape.handle,
						nationality: aiContent.shape.players.element.shape.nationality,
						birthDate: aiContent.shape.players.element.shape.birthDate,
						attributes: matchContent.shape.players.element.shape.attributes,
						/** Attributes estimated rather than measured; the UI marks them. */
						estimated: aiContent.shape.players.element.shape.estimated,
						/** Mains, then secondary, then weak champions with their mastery. */
						pool: z.array(
							z.strictObject({
								champion: championId,
								kind: z.enum(["main", "secondary", "weak"]),
								mastery:
									matchContent.shape.players.element.shape.mastery.element.shape
										.value,
							}),
						),
					}),
				),
			}),
	),
	pool: z.array(championId),
	/** Roles each champion plays, with their tier; for the pool and champion details. */
	positions: z.record(
		championId,
		z.array(z.strictObject({ role: z.enum(ROLES), tier: z.enum(TIERS) })),
	),
	/** Each champion of the pool with the roles it plays, for the role filter (U3). */
	champions: z.array(
		z.strictObject({
			id: championId,
			name: aiContent.shape.champions.element.shape.name,
			roles: z.array(z.enum(ROLES)),
		}),
	),
});

export type SeriesOptions = z.infer<typeof seriesOptions>;
export type ContentSet = (typeof CONTENT_SETS)[number];
export type DraftAdvice = z.infer<typeof draftAdvice>;
export type DraftView = z.infer<typeof draftView>;
export type Role = (typeof ROLES)[number];
export type Side = (typeof SIDES)[number];
export type SideChoice = (typeof SIDE_CHOICES)[number];
