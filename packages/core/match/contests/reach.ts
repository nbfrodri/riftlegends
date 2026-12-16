import type { Side } from "@rift-legends/contracts";
import plays from "../../content/real/pro-plays.json";
import { min } from "../../math";
import { idiv } from "../../math/int";
import { CONTEST_IDS, SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import { inhibitorDownIn } from "../map-state";
import { gameSecond } from "../player-state";
import { upAt } from "../presence";
import {
	inhibitorDown,
	LANES,
	type Lane,
	type MatchState,
	other,
} from "../state";
import { roll } from "./contest";

/**
 * How far a push or a window of `side` can go at a second of the game,
 * from the defenders the rival has up (plan 38, #1115).
 */
export interface Reach {
	/** The game can end: the nexus towers and the nexus are open (E6). */
	readonly closing: boolean;
	/** The base turret and the inhibitor can fall: the rival is nearly beaten or already has one down (E8, #1474). */
	readonly pressing: boolean;
}

/** A reach that stops at the towers of the lanes. */
export const SHORT: Reach = { closing: false, pressing: false };

/** A reach with nothing left to stop it. */
const OPEN: Reach = { closing: true, pressing: true };

/**
 * Players more than the defenders that a side needs up to go past what it
 * closes with: five against three (C1, E8, #1133).
 */
const LEAD = 2;

/**
 * The reach of `side` at second `at`: from the 21st minute on, it closes
 * against `closeWithUp` defenders up. A first inhibitor falls against one
 * more, and so does the nexus with the baron's buff (C1), but only to a side
 * that has a lead of two players: five against three. With the baron's buff
 * a first inhibitor falls against any number: the pros take a third of those
 * five against five (K19). Before 25:00 a side goes for its first one only
 * as often as the pros (`firstInhibitorChance`). With one inhibitor down
 * already, the base is open and the rest fall as they come, and the side
 * goes for the end as often as the pros' games ended within a minute of
 * their first inhibitor, by the defenders up (`goesForEnd`, #1474).
 * A tower of the nexus, in three minutes back, and an inhibitor, in five,
 * are worth nothing to a team that cannot press on.
 *
 * The baron's buff counts until its last minute: games a four-against-three
 * or a spent buff ended were not the ones the pros end (K21, K40, #1133).
 */
export function reach(state: MatchState, side: Side, at: number): Reach {
	if (state.minute < state.context.rules.conversion.nexusFrom) return SHORT;
	const rival = other(side);
	const up = upAt(state, at);
	const defenders = up[rival].length;
	const ahead = up[side].length - defenders >= LEAD;
	const { closeWithUp } = state.context.rules.conversion;
	const buffed = state[side].buffs.baron > state.minute + 1;
	const closes = closeWithUp + (buffed && ahead ? 1 : 0);
	const first =
		defenders <= closes || (ahead && defenders <= closeWithUp + 1) || buffed;
	return {
		closing:
			defenders <= closes ||
			(inhibitorDown(state[rival], at) && goesForEnd(state, side, defenders)),
		pressing:
			inhibitorDown(state[rival], at) ||
			(first && goesForInhibitor(state, side)),
	};
}

const SCALE = 10_000;
/**
 * The minutes of the pros' first inhibitors: 20:00 to 29:59; from 25:00
 * nothing holds them. The origin of the bins of `firstInhibitorMinutes`
 * (`inhibitorMinutes.from` in the data pipeline), not a rule: it matches
 * `nexusFrom` today, but the data would not move with it.
 */
const FROM_MINUTE = 20;
const FREE_FROM = 5;

/**
 * Chance, per 10,000, that a side goes for its first inhibitor in minute
 * `minute` of the game (K19): before 25:00, the pros' first inhibitors per
 * second played in that minute over their rate from 25:00 to 29:59. It holds
 * back the early ones (a pro team takes 11 % of its first inhibitors before
 * 25:00).
 */
export function firstInhibitorChance(minute: number): number {
	const index = minute - 1 - FROM_MINUTE;
	const { taken, seconds } = plays.firstInhibitorMinutes;
	if (index >= FREE_FROM) return SCALE;
	if (index < 0) return 0;
	const sum = (values: readonly number[]) =>
		values.slice(FREE_FROM).reduce((all, n) => all + n, 0);
	const rate = idiv(
		(taken[index] as number) * sum(seconds) * SCALE,
		(seconds[index] as number) * sum(taken),
	);
	return min(rate, SCALE);
}

/**
 * Whether `side`, with the rival's base open, goes for the end this minute
 * against `defenders` up: as often as the pros' games ended within 60 s of
 * the winner's first inhibitor with that many up (#1474). The chance is per
 * 10,000, the scale of `roll`.
 */
function goesForEnd(state: MatchState, side: Side, defenders: number) {
	const chance = plays.baseEnds[defenders] ?? 0;
	const { seed, game } = state.context;
	const rng = createRng(
		deriveSeed(
			seed,
			SCOPES.match,
			game,
			state.minute,
			CONTEST_IDS.baseEnd,
			side === "blue" ? 0 : 1,
		),
	);
	return roll(rng, chance);
}

/** Whether `side` goes for its first inhibitor this minute: one draw per side and minute (K19). */
function goesForInhibitor(state: MatchState, side: Side) {
	const chance = firstInhibitorChance(state.minute);
	if (chance >= SCALE) return true;
	const { seed, game } = state.context;
	const rng = createRng(
		deriveSeed(
			seed,
			SCOPES.match,
			game,
			state.minute,
			CONTEST_IDS.firstInhibitor,
			side === "blue" ? 0 : 1,
		),
	);
	return roll(rng, chance);
}

/**
 * The reach of a push of `side` in `lane` at second `at` against `loser`, as
 * the minute's pushes have left it: with the rival's inhibitor of that lane
 * down, its super minions are at the walls of the base and nobody who
 * defends it stops them (E9, #1133). Elsewhere it is the side's own reach,
 * and the team presses one inhibitor a minute: with one of the rival's
 * already down this minute, it is there and presses no other (#1474).
 */
export function pushReach(
	state: MatchState,
	side: Side,
	loser: Pick<MatchState["blue"], "inhibitors" | "inhibitorFalls">,
	lane: Lane,
	at: number,
): Reach {
	const own = reach(state, side, at);
	const late = state.minute >= state.context.rules.conversion.nexusFrom;
	if (late && inhibitorDownIn(loser, lane, at)) return OPEN;
	const start = gameSecond(state.minute, 0);
	const pressed = LANES.some((each) => {
		const fell = loser.inhibitorFalls[each].second;
		return fell >= start && fell <= at;
	});
	return pressed ? { ...own, pressing: false } : own;
}
