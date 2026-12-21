import type { Side } from "@rift-legends/contracts";
import { SCALE } from "../math";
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

const weightOf = (state: MatchState, side: Side, play: Play) =>
	state.context.plans[side][play][phaseOf(state.minute)];

/**
 * `chance` of `play` in the minute, moved by how much both plans want it. Not
 * rounded: the chance of a fight comes with decimals (`fightChance`).
 */
export function plannedChance(state: MatchState, play: Play, chance: number) {
	const weight = jointWeight(
		weightOf(state, "blue", play),
		weightOf(state, "red", play),
	);
	return weight === SCALE ? chance : (chance * weight) / SCALE;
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
