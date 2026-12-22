import type { Side } from "@rift-legends/contracts";
import { roundHalfEven } from "../math/int";
import type { MatchCause } from "./cause-keys";
import { relativeLead } from "./contests/gold";
import type { MatchState } from "./state";

/** Whether each side had turned its early game into gold at the checkpoint. */
export type EarlyConversion = Readonly<Record<Side, boolean>>;

export const NOT_CONVERTED: EarlyConversion = { blue: false, red: false };

/**
 * Settles once, at the end of minute `earlyFadeFrom`, which sides have the
 * relative gold lead that keeps an early composition strong (plan 08, V2).
 * What the gold does afterwards changes nothing.
 */
export function markConversion(state: MatchState): MatchState {
	const { rules } = state.context;
	if (state.minute !== rules.earlyFadeFrom) return state;
	const lead = relativeLead(state.blue.paid, state.red.paid, rules);
	return {
		...state,
		converted: {
			blue: lead >= rules.earlyConvertLead,
			red: -lead >= rules.earlyConvertLead,
		},
	};
}

/** Points `side` loses in the minute being played, never negative. */
function fadeOf(state: MatchState, side: Side): number {
	const { earlyFadeFrom, earlyFadeTo, earlyFadePoints } = state.context.rules;
	const past = state.minute - earlyFadeFrom;
	if (past <= 0 || state.converted[side]) return 0;
	const length = earlyFadeTo - earlyFadeFrom;
	const full = state.context[side].earlyPeaks * earlyFadePoints;
	return roundHalfEven(full * (past < length ? past : length), length);
}

/**
 * What the early compositions that did not convert have lost, as blue's edge:
 * each early champion takes away more every minute until `earlyFadeTo`.
 */
export function earlyFade(state: MatchState): readonly MatchCause[] {
	const points = fadeOf(state, "red") - fadeOf(state, "blue");
	return points === 0 ? [] : [{ key: "earlyFade", points }];
}
