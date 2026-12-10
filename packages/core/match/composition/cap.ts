import { abs } from "../../math";
import { idiv, roundHalfEven } from "../../math/int";
import type { MatchCause } from "../cause-keys";

/** 8 points: the most the composition moves a contest (decision of 23-11-2026). */
const CAP = 80_000;

/**
 * The global cap of the composition (plan 08, C8): when the crossing, the
 * coherence, the damage profile and the lockdown add up to more than 8 points
 * of size, each keeps its share of 8. The net margin is rounded first and the
 * units left go to the largest remainders, by key on a tie, so the causes sum
 * to it without passing the cap or changing sign. Below the cap, nothing
 * changes.
 */
export function capComposition<T extends MatchCause>(
	causes: readonly T[],
): readonly T[] {
	const size = causes.reduce((sum, c) => sum + abs(c.points), 0);
	if (size <= CAP) return causes;
	const net = roundHalfEven(
		causes.reduce((sum, c) => sum + c.points, 0) * CAP,
		size,
	);
	const shares = causes.map((cause) => {
		const scaled = cause.points * CAP;
		const points = idiv(scaled, size);
		return { cause, points, rest: scaled - points * size };
	});
	let left = net - shares.reduce((sum, s) => sum + s.points, 0);
	const step = left > 0 ? 1 : -1;
	// Largest remainder in the direction of the units left, then by key.
	const order = shares
		.filter((s) => s.rest * step > 0)
		.sort(
			(a, b) =>
				(b.rest - a.rest) * step ||
				(a.cause.key < b.cause.key ? -1 : a.cause.key > b.cause.key ? 1 : 0),
		);
	for (const share of order) {
		if (left === 0) break;
		share.points += step;
		left -= step;
	}
	return shares.map(({ cause, points }) => ({ ...cause, points }));
}
