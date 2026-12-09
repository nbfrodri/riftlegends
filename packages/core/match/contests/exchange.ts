import { ROLES, type Side } from "@rift-legends/contracts";
import { SCALE } from "../../math";
import { clamp, idiv } from "../../math/int";
import type { Rng } from "../../rng/streams";
import { type MatchState, other } from "../state";
import { roll } from "./contest";

/** Chance, per 10,000, of each extra kill of a fight before the teams' traits. */
const EXCHANGE_CHANCE = 2300;
const AGGRESSION_POINTS = 25;
const POSITIONING_POINTS = 30;

/**
 * How a fight's kills follow its margin (plan 39, #1192), per 10,000 of the
 * exchange chance: the loser's grow from `LOSER_FLOOR` by `LOSER_RISE` at a
 * sure win, the winner's shrink from `WINNER_SHARE` by `WINNER_DROP`. From the
 * pro shape of the fights (deaths at most 15 s apart, 2026 timelines): from
 * minute 25, 67 % are clean and 23 % leave four or more dead.
 */
const LOSER_FLOOR = 1700;
const LOSER_RISE = 22_900;
const WINNER_SHARE = 4600;
const WINNER_DROP = 1100;

/** The exchange chance against `defended`: both teams' aggression, his positioning. */
function exchange(state: MatchState, defended: Side) {
	const { blue, red } = state.context;
	const aggression = (blue.aggression + red.aggression) * AGGRESSION_POINTS;
	const defense = state.context[defended].positioning * POSITIONING_POINTS;
	return EXCHANGE_CHANCE + aggression - defense;
}

/**
 * Chance, per 10,000, of each of the four extra kills on the `loser` and on
 * the winner of a fight the winner had `chance` to win: a clear fight is
 * clean and can wipe the loser out, an even one is a trade. An upset counts
 * as an even fight.
 */
export function exchangeChances(
	state: MatchState,
	loser: Side,
	chance: number,
) {
	const margin = clamp((chance - SCALE / 2) * 2, 0, SCALE);
	const of = (base: number, share: number) =>
		clamp(idiv(base * share, SCALE), 0, SCALE);
	return {
		loser: of(
			exchange(state, loser),
			LOSER_FLOOR + idiv(LOSER_RISE * margin, SCALE),
		),
		winner: of(
			exchange(state, other(loser)),
			WINNER_SHARE - idiv(WINNER_DROP * margin, SCALE),
		),
	};
}

/** How many of the four extra kills land, each at `chance`. */
export function extraKills(chance: number, rng: Rng) {
	let kills = 0;
	for (let i = 1; i < ROLES.length; i++) {
		if (roll(rng, chance)) kills++;
	}
	return kills;
}
