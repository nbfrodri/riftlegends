import { z } from "zod";
import { competitionCommands, competitionQueries } from "./competition/index";
import { contentSet } from "./draft/index";
import { defineCommands, defineQueries } from "./envelope";
import { defineFacts } from "./facts";

// Catalog of the career module (plan 13, P1): one state and one position that
// compose the season. The season's kinds and the draft flow keep their own
// schemas, so the competition hub and the draft screens work unchanged.

const teamId = z.string().min(1).max(64);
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

export const careerQueries = defineQueries(seasonQueries);

export const careerFacts = defineFacts({
	/** The versions the career starts with (plan 13, C1). */
	"career.created": {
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
});
