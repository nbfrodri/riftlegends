import { idiv, roundHalfEven } from "./int.ts";

/** The median of whole numbers in any order, half to even; none of an empty list. */
export function medianOf(values: readonly number[]): number | undefined {
	const sorted = [...values].sort((a, b) => a - b);
	const half = idiv(sorted.length, 2);
	const upper = sorted[half];
	if (upper === undefined || sorted.length % 2 === 1) return upper;
	return roundHalfEven((sorted[half - 1] ?? upper) + upper, 2);
}
