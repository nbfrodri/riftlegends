import { z } from "zod";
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
