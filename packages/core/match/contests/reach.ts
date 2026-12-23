import type { Side } from "@rift-legends/contracts";
import { CONTEST_IDS, SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import { inhibitorDownIn, towersDownAt } from "../map-state";
import { BUFF_MINUTES } from "../objective-state";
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
import {
	BASE_CHANCE,
	firstInhibitorChance,
	innerTowerChance,
	NEXT_CHANCE,
} from "./siege-chances";

/**
 * How far a push or a window of `side` can go at a second of the game,
 * from the defenders the rival has up (plan 38, #1115).
 */
export interface Reach {
	/** The game can end: the nexus towers and the nexus are open (E6). */
	readonly closing: boolean;
	/** The inhibitor can fall: the rival is nearly beaten or already has one down (E8, #1474). */
	readonly pressing: boolean;
	/** The base turret can fall: when `pressing`, or now and then without it (#1848). */
	readonly base: boolean;
	/** A lane's inner tower can fall: the side goes for it this minute (#1478). */
	readonly inner: boolean;
}

/** Towers down in a lane once its inner one has fallen: the lane is open. */
const INNER_DOWN = 2;

/** A reach that stops at the base turrets. */
export const SHORT: Reach = {
	closing: false,
	pressing: false,
	base: false,
	inner: true,
};

/** A reach with nothing left to stop it. */
const OPEN: Reach = {
	closing: true,
	pressing: true,
	base: true,
	inner: true,
};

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
 * five against five (K19). A side goes for its first one as often as the
 * pros do with as many of the rival's lanes open (`firstInhibitorChance`,
 * #1848). With one inhibitor down
 * already, the base is open: with that reach the next ones fall as they
 * come; without it, a side goes for one often enough to take them as the
 * pros do in a minute of open base without reach (`NEXT_CHANCE`, #1474). Without that
 * reach, before the first one, a side still takes a base turret alone as
 * often as the pros do (`BASE_CHANCE`, #1848).
 * A tower of the nexus, in three minutes back, and an inhibitor, in five,
 * are worth nothing to a team that cannot press on.
 *
 * Baron helps press the base for its full duration (#1478). To close, it
 * counts only before its last minute and with a lead (K21, K40, #1133).
 */
export function reach(state: MatchState, side: Side, at: number): Reach {
	const inner = goes(
		state,
		side,
		CONTEST_IDS.innerTower,
		innerTowerChance(state.minute),
	);
	if (state.minute < state.context.rules.conversion.nexusFrom)
		return { ...SHORT, inner };
	return { ...reachPast(state, side, at), inner };
}

/**
 * Whether `side` has Baron's buff at second `at`: from the second it fell to
 * three minutes later. The buff counter names only the minute of expiry; the
 * respawn keeps the second at which Baron fell, so a mid-minute take gets all
 * three minutes and none before it.
 */
function baronPressure(state: MatchState, side: Side, at: number) {
	if (state[side].buffs.baron < state.minute) return false;
	const taken =
		state.objectives.baron - state.context.rules.objectives.baron.respawn;
	return taken <= at && at < taken + BUFF_MINUTES.baron * 60;
}

/** How far past the inner towers a side reaches (`reach`). */
function reachPast(
	state: MatchState,
	side: Side,
	at: number,
): Omit<Reach, "inner"> {
	const rival = other(side);
	const up = upAt(state, at);
	const defenders = up[rival].length;
	const ahead = up[side].length - defenders >= LEAD;
	const { closeWithUp } = state.context.rules.conversion;
	const buffed = state[side].buffs.baron > state.minute + 1;
	const closes = closeWithUp + (buffed && ahead ? 1 : 0);
	const first =
		defenders <= closes ||
		(ahead && defenders <= closeWithUp + 1) ||
		baronPressure(state, side, at);
	const opened = inhibitorDown(state[rival], at);
	const pressing = opened
		? first || goes(state, side, CONTEST_IDS.nextInhibitor, NEXT_CHANCE)
		: first && goesForInhibitor(state, side, at);
	return {
		closing: defenders <= closes,
		pressing,
		base:
			pressing ||
			(!opened &&
				!first &&
				goes(state, side, CONTEST_IDS.baseTurret, BASE_CHANCE)),
	};
}

/** Whether `side` goes for something this minute with `chance`: one draw per side and minute, of its own `id`. */
function goes(
	state: MatchState,
	side: Side,
	id: (typeof CONTEST_IDS)[keyof typeof CONTEST_IDS],
	chance: number,
) {
	const { seed, game } = state.context;
	const { minute } = state;
	const index = side === "blue" ? 0 : 1;
	const rng = createRng(
		deriveSeed(seed, SCOPES.match, game, minute, id, index),
	);
	return roll(rng, chance);
}

/**
 * Whether `side` goes for its first inhibitor this minute, with the rival's
 * lanes open at second `at` (#1848).
 */
function goesForInhibitor(state: MatchState, side: Side, at: number) {
	const rival = state[other(side)];
	const open = LANES.filter(
		(lane) => towersDownAt(rival, lane, at) >= INNER_DOWN,
	).length;
	const chance = firstInhibitorChance(open);
	return goes(state, side, CONTEST_IDS.firstInhibitor, chance);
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
	return pressed ? { ...own, pressing: false, base: false } : own;
}
