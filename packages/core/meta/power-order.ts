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

/** Who `id` passes last on its way to `to`: the nearest one at least. */
function lastPassed(steps: Values, id: string, to: number, side: Direction) {
	const own = steps.get(id) ?? 0;
	const [last] = [...steps]
		.filter(([rival, at]) => rival !== id && (at - own) * side >= 0)
		.sort(([, a], [, b]) => (a - b) * side)
		.filter(([, rival], i) => i === 0 || (to - rival) * side >= 0)
		.slice(-1);
	return last?.[0];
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
 * Moves some champions of a role by tier steps (`tierSteps`): each one passes
 * those within its step, with all of a tie, and one at least. They all start
 * from the order before the patch, so the order of the changes does not
 * matter, and who does not change keeps its order and its ties. `steps` is
 * what each one took on its own; who has nobody to pass is not in it.
 */
export function reorder(
	power: Values,
	curve: readonly number[],
	counts: TierCounts,
	wanted: Values,
): { readonly power: Values; readonly steps: Values } {
	const before = tierSteps(power, counts);
	// The steps of each place when nobody ties, the best place first.
	const untied = new Map([...power.keys()].map((id, i) => [id, -i]));
	const places = [...tierSteps(untied, counts).values()];
	const steps = new Map<string, number>();
	const order = [...power].map(([id, own]): Place => {
		const from = before.get(id) ?? 0;
		const step = wanted.get(id) ?? 0;
		const side = step > 0 ? 1 : -1;
		const to = from + step;
		const rival = step === 0 ? undefined : lastPassed(before, id, to, side);
		if (rival === undefined) return { id, at: own, side: 0, to };
		const at = power.get(rival) ?? 0;
		const beyond = [...power.values()].filter((p) => (p - at) * side > 0);
		const place = side > 0 ? beyond.length : places.length - 1 - beyond.length;
		steps.set(id, (places[place] ?? 0) - from);
		return { id, at, side, to };
	});
	const after = regrade(order.sort(inOrder), curve);
	return {
		power: new Map([...power].map(([id, own]) => [id, after.get(id) ?? own])),
		steps,
	};
}
