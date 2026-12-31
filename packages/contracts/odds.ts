import { z } from "zod";
import { seriesId } from "./competition/format";
import { draftCommandSchemas } from "./draft/index";
import { teamStrategy } from "./draft/plan";
import { defineQueries, position } from "./envelope";
import { staffId } from "./staff";

// Plan 37 (#1657): what a team knows of its chances to win a series or a
// game. The exact estimate never leaves the core (R5), so no figure here has
// it: the analyst gives a range, and a team without one only a word.

/** Percentage points between two bounds a range can have. */
export const WIN_RANGE_STEP = 5;

const bound = z.int().min(0).max(100).multipleOf(WIN_RANGE_STEP);

/** Set while the estimate still runs: the screen says "Calculando" (P4). */
const provisional = z.boolean();

export const winChance = z.discriminatedUnion("kind", [
	z
		.strictObject({
			kind: z.literal("range"),
			analyst: staffId,
			low: bound,
			high: bound,
			provisional,
		})
		.refine(({ low, high }) => low < high, { path: ["high"] }),
	z.strictObject({
		kind: z.literal("word"),
		word: z.enum(["favorite", "even", "underdog"]),
		provisional,
	}),
]);
export type WinChance = z.output<typeof winChance>;

const quick = draftCommandSchemas["series.start"]
	.pick({
		teams: true,
		format: true,
		fearless: true,
		content: true,
	})
	.required();

/** A session query like career.copyStatus. The host owns the running work. */
export const oddsQueries = defineQueries({
	"odds.view": z.discriminatedUnion("screen", [
		quick.extend({ screen: z.literal("quick") }),
		z.strictObject({ screen: z.literal("preview"), series: seriesId }),
		z.strictObject({ screen: z.literal("plan"), strategy: teamStrategy }),
		z.strictObject({ screen: z.literal("result"), game: position }),
		z.strictObject({ screen: z.literal("cancel") }),
	]),
});
export type OddsRequest = z.infer<(typeof oddsQueries.kinds)["odds.view"]>;
/** What the draft gave the user; it never says by how much. */
export type DraftEffect = "up" | "down" | "same";
/**
 * `name` is the analyst's, known before the first range. A chance is `null`
 * until its samples give one to show.
 */
export type OddsView =
	| { chance: WinChance | null; name: string | null }
	| { before: WinChance; after: null }
	| { before: WinChance; after: WinChance; moved: DraftEffect };
