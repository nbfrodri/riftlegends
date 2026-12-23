import { SCALE } from "../math/fixed";
import { max, min } from "../math/int";
import { tierSteps } from "./tier-steps";
import type { TierCounts } from "./tiers";

/** Limits of a champion's power: 0 and 10,000. */
export const MAX_POWER = SCALE;

type Direction = 1 | -1;
type Values = ReadonlyMap<string, number>;

/**
 * Whether a patch can move a champion of a role that way: there is a rival
 * level with it or beyond. `steps` has the best first, as `tierSteps` gives it.
 */
export function hasRoom(steps: Values, id: string, direction: Direction) {
	const own = steps.get(id) ?? 0;
	const next = [...steps.values()].at(direction > 0 ? 1 : -2);
	return next !== undefined && (next - own) * direction >= 0;
}

/** A champion in the new order: at a power of the old one, or by its side. */
interface Place {
	readonly id: string;
	readonly at: number;
	readonly side: Direction | 0;
	/** The steps it was sent to, for those sent past the same rival. */
	readonly to: number;
}

const inOrder = (a: Place, b: Place) =>
	a.at - b.at || a.side - b.side || a.to - b.to || (a.id < b.id ? 1 : -1);

/**
 * The powers of a role in the new order, each the one its place has in
 * `curve`. The changes alone cannot keep them: a nerfed champion leaves the
 * top and nobody takes it, so the powers would close up until an id decided
 * the tiers. A tie nobody broke takes its last place, and stays one.
 */
function regrade(order: readonly Place[], curve: readonly number[]) {
	const values = [...curve].sort((a, b) => a - b);
	const after = new Map<string, number>();
	let last = -1;
	for (const [i, { id, at, side }] of order.entries()) {
		const below = order[i - 1];
		const tied = side === 0 && below?.side === 0 && below.at === at;
		if (!tied)
			last = min(
				max(values[i] ?? 0, last + 1),
				MAX_POWER - (order.length - 1 - i),
			);
		after.set(id, last);
	}
	return after;
}

/**
 * Moves some champions of a role by tier steps (`tierSteps`). Each one passes
 * those within its step, with all of a tie, and as many more as it takes to
 * end further its way: at least one, and one for each champion sent the same
 * way that overtakes it. Who does not change keeps its order and its ties.
 * `steps` is what each one really moved; who has nobody left to pass stays
 * where it was and is not in it.
 */
export function reorder(
	power: Values,
	curve: readonly number[],
	counts: TierCounts,
	wanted: Values,
): { readonly power: Values; readonly steps: Values } {
	const before = tierSteps(power, counts);
	const from = (id: string) => before.get(id) ?? 0;
	// The steps of each place when nobody ties, from the worst place.
	const untied = new Map([...power.keys()].map((id, i) => [id, -i]));
	const places = [...tierSteps(untied, counts).values()].reverse();
	/** The rivals each champion that moves has to pass, at least. */
	const least = new Map<string, number>();
	const sideOf = (id: string): Place["side"] => {
		if (!least.has(id)) return 0;
		return (wanted.get(id) ?? 0) > 0 ? 1 : -1;
	};
	/** Those level with `id` or beyond that do not move its way, nearest first. */
	const rivalsOf = (id: string) => {
		const side = sideOf(id);
		return [...before]
			.filter(([rival, at]) => rival !== id && (at - from(id)) * side >= 0)
			.filter(([rival]) => sideOf(rival) !== side)
			.sort(([, a], [, b]) => (a - b) * side);
	};
	const placeOf = (id: string, own: number): Place => {
		const side = sideOf(id);
		if (side === 0) return { id, at: own, side, to: 0 };
		const to = from(id) + (wanted.get(id) ?? 0);
		const [last] = rivalsOf(id)
			.filter(([, at], i) => i < (least.get(id) ?? 0) || (to - at) * side >= 0)
			.slice(-1);
		return { id, at: power.get(last?.[0] ?? id) ?? own, side, to };
	};
	let short = [...wanted].filter(([, step]) => step !== 0).map(([id]) => id);
	for (const id of short) least.set(id, 0);
	for (;;) {
		for (const id of short) {
			const next = (least.get(id) ?? 0) + 1;
			if (next > rivalsOf(id).length) least.delete(id);
			else least.set(id, next);
		}
		const order = [...power].map(([id, own]) => placeOf(id, own)).sort(inOrder);
		const steps = new Map(
			order.flatMap(({ id, side }, i) =>
				side === 0 ? [] : [[id, (places[i] ?? 0) - from(id)] as const],
			),
		);
		short = [...steps]
			.filter(([id, step]) => step * (sideOf(id) || 1) <= 0)
			.map(([id]) => id);
		if (short.length > 0) continue;
		const after = regrade(order, curve);
		return {
			power: new Map([...power].map(([id, own]) => [id, after.get(id) ?? own])),
			steps,
		};
	}
}
