import { ROLES, type Side } from "@rift-legends/contracts";
import pros from "../../content/real/pro-leads.json";
import { max, min } from "../../math";
import { weighted } from "../../rng/helpers";
import { CONTEST_IDS, SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import { withMarks } from "../attribution/champion-weights";
import type { MatchCause } from "../cause-keys";
import { CONVERSION_TIME, type ConversionWindow } from "../conversion-window";
import { gameSecond } from "../player-state";
import { upAt } from "../presence";
import { type MatchState, other } from "../state";
import { killsOver } from "./chase";
import type { ContestEvent } from "./contest";
import { type Edge, outcome } from "./edge";

// The defenders who stand in the way of the winner who ends the game after a
// fight (#2073): the pros kill most of them as the first nexus tower falls.

const FELL: MatchCause = { key: "nexusDefence", points: 0 };

/**
 * How many defenders die to a winner who ends the game, of those `there` as the
 * first nexus tower falls, dead since the fight or up: a draw of the pros'.
 */
function deathsOf(state: MatchState, there: number, now: number) {
	const deaths = pros.closingDefenders[min(there, 4) - 1];
	if (!deaths) return 0;
	const { seed, game } = state.context;
	const key = [game, state.minute, CONTEST_IDS.nexusDefence, now];
	return weighted(createRng(deriveSeed(seed, SCOPES.match, ...key)), deaths);
}

/** The players of `side` there as its first nexus tower falls at second `at`: up, or dead since the fight that ended at `fought`. */
const thereAt = (state: MatchState, side: Side, fought: number, at: number) => {
	const { players } = state[side];
	return ROLES.filter(
		(role) => players[role].respawnAt <= at || players[role].diedAt > fought,
	);
};

/**
 * The kills of the side of `window` as it reaches the nexus at second `now` of
 * the game, once, with the `result` of its siege: those the pros get of the
 * defenders there, less the ones it has already killed since the fight. A push
 * of the minute may have taken the first tower before.
 */
export function defendersFall(
	state: MatchState,
	{ side, until, closing, defended }: ConversionWindow,
	now: number,
	result: Edge,
): ContestEvent[] {
	if (!closing || defended) return [];
	const rival = other(side);
	const up = upAt(state, now);
	const fought = until - CONVERSION_TIME;
	const { players, nexusTowerFalls } = state[rival];
	const fall = nexusTowerFalls
		.map((tower) => tower.second)
		.filter((second) => second > fought)
		.reduce(min, now);
	const there = thereAt(state, rival, fought, fall);
	const left = there.filter((role) => up[rival].includes(role));
	const fell = there.filter(
		(role) => players[role].diedAt > fought && !left.includes(role),
	).length;
	const deaths = deathsOf(state, left.length + fell, now);
	const count = min(max(0, deaths - fell), left.length);
	if (count === 0) return [];
	const second = now - gameSecond(state.minute, 0);
	const { kills, marks } = killsOver(
		state,
		side,
		count,
		second,
		{ ...up, [rival]: left },
		CONTEST_IDS.nexusDefence,
	);
	const { kill, assist } = state.context.rules.economy;
	return [
		{
			kind: "kill",
			side,
			zone: `base-${rival}`,
			second,
			kills,
			gold: { blue: 0, red: 0, [side]: count * (kill + assist) },
			...withMarks(outcome(result, side), [FELL, ...marks]),
		},
	];
}
