import type { Side } from "@rift-legends/contracts";
import { SCALE } from "../math";
import { clamp, roundHalfEven } from "../math/int";
import { CONTEST_IDS, SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import type { MatchCause } from "./cause-keys";
import {
	imposed,
	jointWeight,
	type Play,
	planPoints,
} from "./composition/plans";
import { roll } from "./contests/contest";
import { phaseOf } from "./contests/edge";
import type { MatchState } from "./state";

// How the game plans of both teams enter a game (plan 08, #355): they move how
// often each play comes and, on top of what the state says (gold, phase,
// crossings, players up), which side imposes it. Two teams without a plan
// play the same game to the last draw (J4).

// Simulation minute 1 starts at 00:00. Plans use the elapsed minutes on the clock.
const weightOf = (state: MatchState, side: Side, play: Play) =>
	state.context.plans[side][play][phaseOf(state.minute - 1)];

/**
 * Chance per 10,000 after both plans. Neutral weights preserve the exact
 * threshold used by roll, including any fractional part from fightChance.
 */
export function plannedChance(state: MatchState, play: Play, chance: number) {
	const weight = jointWeight(
		weightOf(state, "blue", play),
		weightOf(state, "red", play),
	);
	if (weight === SCALE) return chance;
	// Keep four decimal places of the base chance before applying the weight.
	const scaled = chance * SCALE;
	const fixed = scaled - (scaled % 1);
	return clamp(roundHalfEven(fixed * weight, SCALE * SCALE), 0, SCALE);
}

/** What a side's plan adds to its edge to impose `play`. */
export function planCause(
	state: MatchState,
	side: Side,
	play: Play,
): MatchCause[] {
	const points = planPoints(weightOf(state, side, play));
	return points === 0 ? [] : [{ key: "gamePlan", points }];
}

/** Both sides' `planCause`, for a play with no other causes of its own. */
export const planCauses = (state: MatchState, play: Play) => ({
	blue: planCause(state, "blue", play),
	red: planCause(state, "red", play),
});

/** Chance, per 10,000, that blue starts `play` when the state gives `chance`. */
export const startChance = (state: MatchState, play: Play, chance: number) =>
	imposed(chance, weightOf(state, "blue", play), weightOf(state, "red", play));

/**
 * Who starts the fight of the minute: the side the state favours, moved by
 * the plans. It never moves who wins it, and draws from its own stream.
 */
export function fightInitiator(state: MatchState, chance: number): Side {
	const { seed, game } = state.context;
	const rng = createRng(
		deriveSeed(
			seed,
			SCOPES.match,
			game,
			state.minute,
			CONTEST_IDS.fightInitiative,
		),
	);
	return roll(rng, startChance(state, "engage", chance)) ? "blue" : "red";
}
