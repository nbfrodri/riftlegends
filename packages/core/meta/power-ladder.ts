import { SCALE } from "../math/fixed";
import { clamp, max, min, roundHalfEven } from "../math/int";
import { tierSteps } from "./tier-steps";
import type { TierCounts } from "./tiers";

/** Limits of a champion's power: 0 and 10,000. */
export const MAX_POWER = SCALE;
/**
 * The step the largest power stands for, one tier over the best S+: without
 * it nobody could ever pass the best champion of a role, and nerf after nerf
 * the powers would close up.
 */
const TOP_STEP = 7 * SCALE;

interface Rung {
	readonly steps: number;
	readonly power: number;
}

/** Where a change leaves a champion, and the steps it really took. */
interface Move {
	readonly step: number;
	readonly power: number;
}

/** The power at `steps`, on the line between the rungs around it. */
function powerAt(rungs: readonly Rung[], steps: number): number {
	const above = rungs.findIndex((rung) => rung.steps >= steps);
	const to = rungs[above] as Rung;
	const from = rungs[above - 1] ?? to;
	if (to.steps === from.steps) return to.power;
	return (
		from.power +
		roundHalfEven(
			(to.power - from.power) * (steps - from.steps),
			to.steps - from.steps,
		)
	);
}

/**
 * The champions of a role as rungs from power to tier steps (`tierSteps`): the
 * power is presence, so the same step is worth thousands of it among the S and
 * a few points among the C. It is the ladder before a patch, so the order of
 * its changes does not matter.
 */
export function powerLadder(
	power: ReadonlyMap<string, number>,
	counts: TierCounts,
) {
	const steps = tierSteps(power, counts);
	const rungs = [
		{ steps: 0, power: 0 },
		...[...steps].map(([id, at]) => ({ steps: at, power: power.get(id) ?? 0 })),
		{ steps: TOP_STEP, power: MAX_POWER },
	].sort((a, b) => a.steps - b.steps);
	return {
		/**
		 * Moves a champion `step` tier steps, as far as the limits let it, and
		 * always by a point at least, which passes all of a tie, also where it
		 * spans two tiers; `undefined` for one already at its limit.
		 */
		move(id: string, step: number): Move | undefined {
			const own = power.get(id);
			const from = steps.get(id);
			if (own === undefined || from === undefined) return undefined;
			if (own === (step > 0 ? MAX_POWER : 0)) return undefined;
			const to = clamp(from + step, 0, TOP_STEP);
			const reached = powerAt(rungs, to);
			return {
				step: to - from,
				power: step > 0 ? max(reached, own + 1) : min(reached, own - 1),
			};
		},
	};
}
