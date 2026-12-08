import { z } from "zod";
import {
	competitionCommands,
	competitionQueries,
	competitionViews,
	stageNameSchema,
} from "./competition/index";
import { contentSet } from "./draft/index";
import { defineCommands, defineQueries } from "./envelope";
import { defineFacts } from "./facts";

// Catalog of the career module (plan 13, P1): one state and one position that
// compose the season. The season's kinds and the draft flow keep their own
// schemas, so the competition hub and the draft screens work unchanged.

export const teamId = z.string().min(1).max(64);
/**
 * A career's id, which names its file: the host makes it and the renderer
 * only names it, so it can never be a path (plan 13, P9).
 */
export const careerId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const uint32 = z
	.int()
	.min(0)
	.max(2 ** 32 - 1);
const version = z.int().min(1);

// A career creates its own season: it neither starts another one nor a tournament.
const {
	"season.create": _season,
	"tournament.create": _tournament,
	...seasonCommands
} = competitionCommands.kinds;

export const careerCommands = defineCommands({
	/**
	 * Starts the career with `team`: copies the content set and creates the
	 * season of its real formats, with `team` as the user's (plan 13, C1).
	 */
	"career.create": z.strictObject({
		team: teamId,
		content: contentSet.default("real"),
		/** Root seed of the career's RNG (plan 05). */
		seed: uint32,
		/**
		 * Whether the board can sack the user (plan 14 §6, D1). It is fixed
		 * for the career, and on unless the user turns it off.
		 */
		sacking: z.boolean().default(true),
	}),
	/**
	 * Turns the sacking option on in a career saved before it existed, once
	 * (plan 14 §6, D11 and I6). No command turns it off.
	 */
	"career.enableSacking": z.strictObject({}),
	...seasonCommands,
});

// Queries that only make sense outside a career.
const {
	"season.exhibition": _exhibition,
	"tournament.preset": _preset,
	"tournament.check": _check,
	...seasonQueries
} = competitionQueries.kinds;

/**
 * What a career session takes: the core's commands plus `career.load`, which
 * the host answers by reading the career's file (plan 13, P9), and the name
 * and ironman of `career.create`.
 */
export const careerSessionCommands = defineCommands({
	...careerCommands.kinds,
	/**
	 * The core's `career.create` plus what the career manager shows, which the
	 * host keeps in the file's `meta` and the core never sees (plan 28, N2).
	 */
	"career.create": careerCommands.kinds["career.create"].extend({
		name: z.string().trim().min(1).max(60),
		ironman: z.boolean(),
	}),
	/** Reopens the saved career `id` in a session that has none. */
	"career.load": z.strictObject({ id: careerId }),
});

const competitionId = z.string().min(1).max(64);

/**
 * What the board asks of a split of the team's league (plan 14, O1): reach the
 * final, finish in the top 4, reach the playoffs or not finish last.
 */
const OBJECTIVE_TARGETS = ["final", "top4", "playoffs", "notLast"] as const;

const placementObjective = z.strictObject({
	id: z.string().min(1).max(64),
	kind: z.literal("placement"),
	competition: competitionId,
	/** Absent when the league has no splits: the whole competition counts. */
	split: stageNameSchema.shape.split,
	target: z.enum(OBJECTIVE_TARGETS),
});
const qualifyObjective = z.strictObject({
	id: z.string().min(1).max(64),
	kind: z.literal("qualify"),
	/** Met by a place at any of them. */
	to: z.array(competitionId).min(1).max(4),
});
export const boardObjective = z.discriminatedUnion("kind", [
	placementObjective,
	qualifyObjective,
]);
export type BoardObjective = z.infer<typeof boardObjective>;

export const careerQueries = defineQueries({
	...seasonQueries,
	/** The career's home: date, next series, objectives and latest series (I1). */
	"career.overview": z.strictObject({}),
	/**
	 * The teams of the top leagues of a content set, with what their board
	 * would ask; it needs no career (E1).
	 */
	"career.teams": z.strictObject({ content: contentSet.default("real") }),
});

/**
 * The core's queries plus what the host answers from the career's file,
 * which the core never sees (plan 13, #731).
 */
export const careerSessionQueries = defineQueries({
	...careerQueries.kinds,
	/** The season's series and games of the user's team against `opponent` (S1). */
	"career.headToHead": z.strictObject({ opponent: teamId }),
	/** The career record of each of `players` with each champion they played (#764). */
	"career.playerRecords": z.strictObject({
		players: z.array(teamId).max(10),
	}),
	/** The manager's clubs, results, titles and sackings (plan 14 §6, Y1). */
	"career.trajectory": z.strictObject({}),
});

const count = z.int().min(0);
const status = z.enum(["pending", "met", "missed"]);
const scheduleSlot = competitionViews.schedule.element.shape;

/** What `career.overview` and `career.teams` answer (plan 14, I1 and E1). */
export const careerViews = {
	overview: z.strictObject({
		team: teamId,
		/** The content set the career copied; its screens read that copy (K2). */
		content: contentSet,
		year: z.int(),
		/** The next day the season plays, or `null` once it is over. */
		day: count.nullable(),
		/** The team's next series; `null` when it has none left to play. */
		next: z
			.strictObject({
				/** The id of `competition.schedule`. */
				series: scheduleSlot.id,
				competition: competitionId,
				stage: scheduleSlot.stage,
				day: count,
				bestOf: scheduleSlot.bestOf,
				round: scheduleSlot.round,
				/** The fearless mode of its competition (#816). */
				fearless: z.enum(["hard", "soft", "off"]),
				/** `null` while the rival is not known yet. */
				opponent: teamId.nullable(),
			})
			.nullable(),
		objectives: z.array(
			z.discriminatedUnion("kind", [
				placementObjective.extend({
					status,
					placement: z.int().min(1).optional(),
				}),
				qualifyObjective.extend({
					status,
					qualified: competitionId.nullable().optional(),
				}),
			]),
		),
		/** The five latest series, newest first. */
		recent: competitionViews.teamProfile.shape.recent,
		/**
		 * The board's trust, from 0 to 10,000, and the seasons that moved it
		 * (plan 14 §6, T4); absent with the sacking option off.
		 */
		board: z
			.strictObject({
				trust: z.int().min(0).max(10000),
				steps: z.array(
					z.strictObject({
						season: z.int(),
						objectives: z.array(
							z.strictObject({ id: z.string(), met: z.boolean() }),
						),
						delta: z.int(),
						trust: z.int().min(0).max(10000),
					}),
				),
			})
			.optional(),
	}),
	/** Won by the user's team first, then by the rival, in the season `year`. */
	headToHead: z.strictObject({
		year: z.int(),
		series: z.tuple([count, count]),
		games: z.tuple([count, count]),
	}),
	/** Wins and losses in every season, one row per player and champion. */
	playerRecords: z.array(
		z.strictObject({
			player: teamId,
			champion: teamId,
			won: count,
			lost: count,
		}),
	),
	trajectory: z.strictObject({
		stints: z.array(
			z.strictObject({
				year: z.int(),
				team: teamId,
				/** Season day the manager arrived, and the day the next club took over. */
				from: count,
				to: count.nullable(),
				results: z.array(
					z.strictObject({
						competition: teamId,
						stage: teamId,
						rank: z.int().min(1),
					}),
				),
				objectives: z.strictObject({ met: count, missed: count }),
				trophies: z.array(teamId),
				sacked: z.strictObject({ reason: z.string() }).nullable(),
			}),
		),
	}),
	teams: z.strictObject({
		/** The year the career's first season plays, which names a new career. */
		year: z.int(),
		/** The leagues with teams, in the order of the content's formats. */
		leagues: z.array(
			z.strictObject({
				id: competitionId,
				/** By rank in the league, the best first. */
				teams: z.array(
					z.strictObject({
						id: teamId,
						name: z.string(),
						short: teamId.optional(),
						leagueRank: z.int().min(1),
						leagueSize: z.int().min(1),
						objectives: z.array(boardObjective),
					}),
				),
			}),
		),
	}),
};
export type CareerOverview = z.infer<typeof careerViews.overview>;
export type CareerHeadToHead = z.infer<typeof careerViews.headToHead>;
export type CareerPlayerRecords = z.infer<typeof careerViews.playerRecords>;
export type CareerTrajectory = z.infer<typeof careerViews.trajectory>;
export type CareerTeams = z.infer<typeof careerViews.teams>;

const factCatalog = defineFacts({
	/** The versions the career starts with (plan 13, C1). */
	"career.created": {
		/** The id the host gave the career, which names its file. */
		id: careerId,
		team: teamId,
		content: contentSet,
		seed: uint32,
		/** Absent in the careers created before the option (plan 14 §6). */
		sacking: z.boolean().optional(),
		/** Version of the app that created the career. */
		gameVersion: z.string().min(1).max(64),
		contentVersion: uint32,
		simVersion: version,
		/** Version of the career's tables (`packages/persistence`). */
		schemaVersion: version,
	},
	/**
	 * The board sacks the user (plan 14 §6, D7): in the block that resolves the
	 * last objective of `season`, and only once.
	 */
	"career.sacked": {
		season: z.int(),
		reason: z.enum(["grave", "repeated"]),
	},
	/** A club let its manager go: it can offer the user the bench (plan 14 §6, O12). */
	"career.vacancyOpened": { team: teamId },
	/** A club offers the user its bench (plan 14 §6, O9). */
	"career.offerReceived": {
		offerId: z.string().min(1).max(64),
		team: teamId,
		/** The day it lapses, counted from the season start. */
		expires: z.int().min(0),
		kind: z.enum(["preseason", "vacancy"]),
	},
	/** An offer lapsed on its day and leaves the list (plan 14 §6, O11). */
	"career.offerExpired": { offerId: z.string().min(1).max(64) },
	/** The user turned the sacking option on (plan 14 §6, I6). */
	"career.sackingEnabled": {},
	/**
	 * The career saved with other rules goes on with this app's (plan 13,
	 * P8): its earlier facts stay as they were played.
	 */
	"career.upgraded": {
		fromSimVersion: version,
		simVersion: version,
		/** Version of the app that loaded it. */
		gameVersion: z.string().min(1).max(64),
	},
	/**
	 * The board's objectives for the season, from the team's rank among the
	 * teams of its league (plan 14, O1).
	 */
	"career.objectivesSet": {
		leagueRank: z.int().min(1),
		leagueSize: z.int().min(1),
		objectives: z.array(boardObjective).max(16),
	},
	/**
	 * The verdict on one objective (plan 14, O3 and O4): the place the team
	 * finished its split in, or the international it qualified for.
	 */
	"career.objectiveResolved": {
		objective: z.string().min(1).max(64),
		met: z.boolean(),
		placement: z.int().min(1).optional(),
		qualified: competitionId.nullable().optional(),
	},
});

export const careerFacts = {
	schema: factCatalog.schema.refine(
		(fact) =>
			fact.type !== "career.objectivesSet" ||
			fact.leagueRank <= fact.leagueSize,
		{ error: "the rank must be within the league" },
	),
};
