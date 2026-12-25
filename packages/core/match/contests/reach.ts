import type { Side } from "@rift-legends/contracts";
import { CONTEST_IDS, SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import type { MatchCause } from "../cause-keys";
import { inhibitorDownIn, towersDownAt } from "../map-state";
import { BUFF_MINUTES } from "../objective-state";
import { gameSecond, minuteOfSecond } from "../player-state";
import { upAt } from "../presence";
import {
	inhibitorDown,
	LANES,
	type Lane,
	type MatchState,
	other,
} from "../state";
import { fightWinner } from "./baron-choice";
import { roll } from "./contest";
import {
	BASE_TIER,
	baronSiegeChance,
	baseTurretChance,
	firstInhibitorChance,
	innerAfterFightChance,
	innerTowerChance,
	NEXT_CHANCE,
	nextInnerChance,
} from "./siege-chances";
import type { Loss } from "./structure-fall";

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
export const OPEN: Reach = {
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
 * Seconds after a baron in which its side is back at its base and does not
 * siege with the buff (#1951): only 15 % of the pros' next structures fall in
 * them.
 */
const BARON_RESET = 30;

/** Seconds from the first nexus tower to the nexus, the pros' median (#1951). */
export const NEXUS_LINE = 14;

/**
 * The reach of `side` at second `at`, from the 21st minute on. Against
 * `closeWithUp` defenders up it closes. Its first inhibitor falls against one
 * more, and so does the nexus with the baron's buff (C1), but only to a side
 * that has a lead of two players: five against three (`hasNumbers`). With the
 * buff the first one falls against any number: the pros take a third of those
 * five against five (K19). A side goes for its first one as often as the pros
 * do with as many of the rival's lanes open (`firstInhibitorChance`, #1848;
 * `baronSiegeChance` with the buff, #1951). With one inhibitor down
 * already, the base is open: with that reach the next ones fall as they
 * come; without it, a side goes for one often enough to take them as the
 * pros do in a minute of open base without reach (`NEXT_CHANCE`, #1474). Without that
 * reach, before the first one, a side still takes a base turret alone as
 * often as the pros do with as many lanes open (`baseTurretChance`, #1848).
 * A tower of the nexus, in three minutes back, and an inhibitor, in five,
 * are worth nothing to a team that cannot press on.
 *
 * Baron helps press the base from 30 s after it to the end of its buff
 * (#1478, #1951). With it a side always goes for an inner tower: its pushes
 * have the pros' pace (`baronInnerPace`), and the winner of a fight chooses
 * (`innerAfterFight`, #2027). To close, it counts only before its last minute
 * and with a lead (K21, K40, #1133).
 */
export function reach(state: MatchState, side: Side, at: number): Reach {
	const inner =
		baronPressure(state, side, at) ||
		goes(state, side, CONTEST_IDS.innerTower, innerTowerChance(state.minute));
	if (state.minute < state.context.rules.conversion.nexusFrom)
		return { ...SHORT, inner };
	return { ...reachPast(state, side, at), inner };
}

/**
 * Whether `side` sieges with Baron's buff at second `at`: from 30 s after it
 * fell, back from its base (#1951), to three minutes after it. The buff counter
 * names only the minute of expiry; the respawn keeps the second at which Baron
 * fell, so a mid-minute take gets its own seconds and none before it.
 */
export function baronPressure(state: MatchState, side: Side, at: number) {
	if (state[side].buffs.baron < state.minute) return false;
	const taken =
		state.objectives.baron - state.context.rules.objectives.baron.respawn;
	return taken + BARON_RESET <= at && at < taken + BUFF_MINUTES.baron * 60;
}

/**
 * Whether the rival of `side` is nearly beaten at second `at`: `closeWithUp`
 * defenders up at most, or one more against a lead of two players.
 */
export function hasNumbers(state: MatchState, side: Side, at: number) {
	const up = upAt(state, at);
	const defenders = up[other(side)].length;
	const { closeWithUp } = state.context.rules.conversion;
	return (
		defenders <= closeWithUp ||
		(defenders <= closeWithUp + 1 && up[side].length - defenders >= LEAD)
	);
}

/**
 * The reach of a window of `side` at second `now`: its own, but it goes for
 * the nexus only if the rival is still nearly beaten when it would fall
 * (#1951), and with the baron for an inner tower only if it chose to
 * (`innerAfterFight`).
 */
export function windowReach(state: MatchState, side: Side, now: number): Reach {
	const how = reach(state, side, now);
	const closing = how.closing && hasNumbers(state, side, now + NEXUS_LINE);
	const inner = baronPressure(state, side, now)
		? innerAfterFight(state, side, now)
		: how.inner;
	return { ...how, closing, inner };
}

/**
 * Whether `side`, which won the last fight and has the baron's buff, goes for
 * an inner tower of `loser` at second `at` (#2027): it chooses once a fight, as
 * often as the pros with the lanes open when it ended, and again when it has
 * opened one since. A draw a minute took them one after the other.
 */
function innerAfterFight(
	state: MatchState,
	side: Side,
	at: number,
	loser: Loss = state[other(side)],
) {
	const { seed, game } = state.context;
	const { fought } = state;
	const before = openLanes(state, side, fought, loser);
	const now = openLanes(state, side, at, loser);
	const key = [game, minuteOfSecond(fought), CONTEST_IDS.innerTower, fought];
	const rng = createRng(
		deriveSeed(seed, SCOPES.match, ...key, ...(now > before ? [now] : [])),
	);
	return roll(
		rng,
		now > before ? nextInnerChance(now) : innerAfterFightChance(before),
	);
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
	const first = hasNumbers(state, side, at) || baronPressure(state, side, at);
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
				goes(
					state,
					side,
					CONTEST_IDS.baseTurret,
					baseTurretChance(openLanes(state, side, at)),
				)),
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

/** The rival's lanes `side` has open at second `at`: their inner tower down. */
export const openLanes = (
	state: MatchState,
	side: Side,
	at: number,
	loser: Loss = state[other(side)],
) => LANES.filter((lane) => towersDownAt(loser, lane, at) >= INNER_DOWN).length;

/**
 * Whether `side` goes for its first inhibitor this minute, with the rival's
 * lanes open at second `at` (#1848), at its own pace with the baron (#1951).
 */
function goesForInhibitor(state: MatchState, side: Side, at: number) {
	const open = openLanes(state, side, at);
	const chance = baronPressure(state, side, at)
		? baronSiegeChance(open, hasNumbers(state, side, at))
		: firstInhibitorChance(open);
	return goes(state, side, CONTEST_IDS.firstInhibitor, chance);
}

/** The marks of a siege against defenders who are up: with the baron, or with only the lanes open. */
const BARON_SIEGE: MatchCause = { key: "baronSiege", points: 0 };
const OPEN_LANES: MatchCause = { key: "openLanes", points: 0 };

/**
 * Why `side` takes its first structures of the base at second `at` from a
 * rival who is not beaten in numbers (#1951): marks of no points, which moved
 * no chance of the event.
 */
export function siegeMarks(
	state: MatchState,
	side: Side,
	next: { readonly kind: string; readonly tier?: number },
	at: number,
): readonly MatchCause[] {
	const inBase = next.kind === "inhibitor" || next.tier === BASE_TIER;
	if (!inBase || inhibitorDown(state[other(side)], at)) return [];
	if (hasNumbers(state, side, at)) return [];
	return [baronPressure(state, side, at) ? BARON_SIEGE : OPEN_LANES];
}

/**
 * The reach of a push of `side` in `lane` at second `at` against `loser`, as
 * the minute's pushes have left it: with the rival's inhibitor of that lane
 * down, its super minions are at the walls of the base (E9, #1133), and it
 * closes with the numbers (`hasNumbers`); against defenders who are up only a
 * siege of the nexus does (`nexusSiege`, #1951). Elsewhere it is the side's
 * own reach, with the choice of the winner of a fight (`innerAfterFight`),
 * and the team presses one inhibitor a minute: with one of the rival's
 * already down this minute, it is there and presses no other (#1474).
 */
export function pushReach(
	state: MatchState,
	side: Side,
	loser: Loss,
	lane: Lane,
	at: number,
): Reach {
	const reached = reach(state, side, at);
	const chose =
		baronPressure(state, side, at) && fightWinner(state, at) === side;
	const own = chose
		? { ...reached, inner: innerAfterFight(state, side, at, loser) }
		: reached;
	const late = state.minute >= state.context.rules.conversion.nexusFrom;
	if (late && inhibitorDownIn(loser, lane, at))
		return { ...OPEN, closing: hasNumbers(state, side, at) };
	const start = gameSecond(state.minute, 0);
	const pressed = LANES.some((each) => {
		const fell = loser.inhibitorFalls[each].second;
		return fell >= start && fell <= at;
	});
	return pressed ? { ...own, pressing: false, base: false } : own;
}
