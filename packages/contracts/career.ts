import { z } from "zod";
import {
	competitionCommands,
	competitionQueries,
	stageNameSchema,
} from "./competition/index";
import { contentSet } from "./draft/index";
import { defineCommands, defineQueries } from "./envelope";
import { defineFacts } from "./facts";

// Catalog of the career module (plan 13, P1): one state and one position that
// compose the season. The season's kinds and the draft flow keep their own
// schemas, so the competition hub and the draft screens work unchanged.

const teamId = z.string().min(1).max(64);
/**
 * A career's id, which names its file: the host makes it and the renderer
 * only names it, so it can never be a path (plan 13, P9).
 */
const careerId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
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
	}),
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
 * the host answers by reading the career's file (plan 13, P9).
 */
export const careerSessionCommands = defineCommands({
	...careerCommands.kinds,
	/** Reopens the saved career `id` in a session that has none. */
	"career.load": z.strictObject({ id: careerId }),
});

export const careerQueries = defineQueries(seasonQueries);

const competitionId = z.string().min(1).max(64);

/**
 * What the board asks of a split of the team's league (plan 14, O1): reach the
 * final, finish in the top 4, reach the playoffs or not finish last.
 */
const OBJECTIVE_TARGETS = ["final", "top4", "playoffs", "notLast"] as const;

const boardObjective = z.discriminatedUnion("kind", [
	z.strictObject({
		id: z.string().min(1).max(64),
		kind: z.literal("placement"),
		competition: competitionId,
		/** Absent when the league has no splits: the whole competition counts. */
		split: stageNameSchema.shape.split,
		target: z.enum(OBJECTIVE_TARGETS),
	}),
	z.strictObject({
		id: z.string().min(1).max(64),
		kind: z.literal("qualify"),
		/** Met by a place at any of them. */
		to: z.array(competitionId).min(1).max(4),
	}),
]);
export type BoardObjective = z.infer<typeof boardObjective>;

const factCatalog = defineFacts({
	/** The versions the career starts with (plan 13, C1). */
	"career.created": {
		/** The id the host gave the career, which names its file. */
		id: careerId,
		team: teamId,
		content: contentSet,
		seed: uint32,
		/** Version of the app that created the career. */
		gameVersion: z.string().min(1).max(64),
		contentVersion: uint32,
		simVersion: version,
		/** Version of the career's tables (`packages/persistence`). */
		schemaVersion: version,
	},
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
