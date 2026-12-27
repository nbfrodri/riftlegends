import type { Side } from "@rift-legends/contracts";
import pros from "../../content/real/pro-barons.json";
import leads from "../../content/real/pro-leads.json";
import { max, SCALE } from "../../math";
import { idiv } from "../../math/int";
import type { MatchCause } from "../cause-keys";
import { BUFF_MINUTES } from "../objective-state";
import type { MatchState } from "../state";
import { goldCauses } from "./gold";

// What the baron does while it is on, to the second it was taken.

/**
 * Seconds since `side` took the baron whose buff it has at second `at`, or
 * none. The buff counter names only the minute of expiry; the respawn keeps the
 * second at which Baron fell, so a mid-minute take gets its own seconds and none
 * before it.
 */
export function baronAge(state: MatchState, side: Side, at: number) {
	if (state[side].buffs.baron < state.minute) return;
	const taken =
		state.objectives.baron - state.context.rules.objectives.baron.respawn;
	const age = at - taken;
	return age >= 0 && age < BUFF_MINUTES.baron * 60 ? age : undefined;
}

/**
 * The log odds that the holder wins a fight with a baron on, as
 * `pros.holder`: `rest` whatever is put in, and `perWeight` and `perMillion`
 * more for all of the usual weight of the gold and for each million points.
 *
 * Lines through two weights (0.5 and 0.2) and two amounts of points (1.5 and
 * 2.5 million) in 16,000 games each of the real pool (seeds 300,000 to
 * 315,999): 0.171 and 0.139 ± 0.005 for each 1 % of gold, 0.745 and 1.042 ±
 * 0.024 for the baron.
 */
const GOT = {
	gold: { rest: 1184, perWeight: 1051 },
	edge: { rest: 3006, perMillion: 2963 },
} as const;

/**
 * In a fight with a baron on (#2069), what the gold weighs, per 10,000 of any
 * other fight, and the points of who has it: with it on, the pros' gold tells
 * much less who wins and the baron much more.
 */
export const HELD = {
	gold: idiv(
		(pros.holder.perPercent - GOT.gold.rest) * SCALE,
		GOT.gold.perWeight,
	),
	points: idiv(
		(pros.holder.edge - GOT.edge.rest) * 1_000_000,
		GOT.edge.perMillion,
	),
} as const;

/**
 * Points of the elder in a fight (#2073): the pros' log odds of having it, over
 * what the simulation gets of each million (provisional until measured).
 */
export const ELDER_POINTS = idiv(leads.elder * 1_000_000, 4850);

const pointsOf = (causes: readonly MatchCause[]) =>
	causes.reduce((sum, { points }) => sum + points, 0);

/**
 * The gold and the baron of both teams in a contest at second `at`, seen from blue;
 * `weight` as in `goldCauses`. The baron adds no less than the gold it silences:
 * far enough ahead, its holder would do better without it (#2073).
 */
export function goldAndBaron(
	state: MatchState,
	contest: Parameters<typeof goldCauses>[1],
	at: number,
	weight?: number,
): readonly MatchCause[] {
	const holder = (["blue", "red"] as const).find(
		(side) => contest === "fight" && baronAge(state, side, at) !== undefined,
	);
	if (!holder) return goldCauses(state, contest, weight);
	const sign = holder === "blue" ? 1 : -1;
	const gold = goldCauses(state, contest, HELD.gold);
	const silenced =
		sign * (pointsOf(goldCauses(state, contest)) - pointsOf(gold));
	const points = sign * max(HELD.points, silenced);
	return [...gold, { key: "baron", points }];
}
