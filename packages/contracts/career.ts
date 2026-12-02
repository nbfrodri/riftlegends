import { z } from "zod";
import { competitionCommands, competitionQueries } from "./competition/index";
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

export const careerQueries = defineQueries(seasonQueries);

export const careerFacts = defineFacts({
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
});
