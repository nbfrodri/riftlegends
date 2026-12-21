import type { Side } from "@rift-legends/contracts";
import innerTowers from "../../content/real/pro-inner-towers.json";
import plays from "../../content/real/pro-plays.json";
import towers from "../../content/real/pro-towers.json";
import { min } from "../../math";
import { idiv } from "../../math/int";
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
import { TAKE, towerChance } from "../turrets";
import { roll } from "./contest";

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
	/** A lane's inner tower can fall: the side goes for it this minute (#1478, #1848). */
	readonly inner: boolean;
}

/** Towers down in a lane once its inner one has fallen: the lane is open. */
const INNER_DOWN = 2;

/** The tier of the base turret, the one before the inhibitor. */
export const BASE_TIER = 3;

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
		innerTowerChance(state.minute, hasReach(state, side, at)),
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

/**
 * Whether `side` has the reach of a push at second `at` (E8, C1): the rival
 * with `closeWithUp` defenders up or fewer, one more against a lead of two,
 * or the baron's buff.
 */
function hasReach(state: MatchState, side: Side, at: number) {
	const up = upAt(state, at);
	const defenders = up[other(side)].length;
	const ahead = up[side].length - defenders >= LEAD;
	const { closeWithUp } = state.context.rules.conversion;
	return (
		defenders <= closeWithUp ||
		(ahead && defenders <= closeWithUp + 1) ||
		baronPressure(state, side, at)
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
	const first = hasReach(state, side, at);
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

const SCALE = 10_000;

/**
 * Chance, per 10,000, that a side goes for its first inhibitor with `open`
 * of the rival's lanes opened, their inner tower down (#1848): the share of
 * the pros' big fights (three or more rivals dead) from 20:00 that ended in
 * their first inhibitor within 60 s with that many lanes open, over the share
 * with three (`pro-towers.json`, `bigFights`). With one lane open they went
 * in after 30 % of them, with three after 79 %. With none open no base
 * turret is in reach.
 */
export function firstInhibitorChance(open: number): number {
	if (open <= 0) return 0;
	const { fights, inhibitors } = towers.bigFights;
	const last = LANES.length - 1;
	const index = min(open, LANES.length) - 1;
	return idiv(
		(inhibitors[index] as number) * (fights[last] as number) * SCALE,
		(fights[index] as number) * (inhibitors[last] as number),
	);
}

/** A structure's falls and the seconds it stood exposed. */
type Falls = readonly number[];

/** How often `falls` come per second next to how often `others` do, per 10,000 and never over it. */
function ratio(
	[falls = 0, seconds = 0]: Falls,
	[otherFalls = 0, otherSeconds = 0]: Falls,
) {
	return min(SCALE, idiv(falls * otherSeconds * SCALE, seconds * otherFalls));
}

/**
 * Chance, per 10,000, that a side without the reach of a push goes this
 * minute for what the pros took as `falls` says, so that it falls as often:
 * their rate per minute over the chance that an even push takes it. The side
 * wins half of those pushes, and they take it with `taken`, per 10,000.
 */
function evenPushChance([falls = 0, seconds = 0]: Falls, taken: number) {
	return min(SCALE, idiv(falls * 60 * 2 * SCALE * SCALE, seconds * taken));
}

/**
 * Where the spans of `pro-towers.json` start: 15:00, then every 5 minutes;
 * the last one is open. Those of `pro-inner-towers.json` start at the second.
 */
const INNER_FROM = 15 * 60;
const INNER_SPAN = 5 * 60;
/** The tier a push takes an inner tower as: the outer one (`pushChance`, #1478). */
const TAKEN_AS = 1;

/**
 * Chance, per 10,000, that a side goes for a lane's inner tower in minute
 * `minute` of the game, by the pros' falls per second exposed in its span
 * (#1478). Up to 20:00, theirs over their outer towers': a push takes both
 * alike, so the inner ones wait as the pros' do, about a fifth of the outer
 * ones' pace; before 15:00 the first span holds. From 20:00 (#1848) the pros
 * take them six to ten times as often with the reach of a push as without
 * it: with it, theirs over their outer towers' with it too; without it, the
 * push is even (`evenPushChance`).
 */
export function innerTowerChance(minute: number, withReach: boolean): number {
	const start = gameSecond(minute, 0);
	const span = idiv(start - INNER_FROM, INNER_SPAN);
	const { outer, inner } = towers.laneTowers;
	if (span < 1) return ratio(inner[0] ?? [], outer[0] ?? []);
	const late = min(span, innerTowers.withReach.length) - 1;
	if (withReach)
		return ratio(
			innerTowers.withReach[late] ?? [],
			innerTowers.outerWithReach[late] ?? [],
		);
	return evenPushChance(
		innerTowers.withoutReach[late] ?? [],
		towerChance(TAKE, TAKEN_AS, start),
	);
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
 * Share, per 10,000, of the minutes a side goes for its next inhibitor
 * without the reach of a push in which it takes one (#1848): 950 in some
 * 4,228 over 8,000 games of the real pool (seeds 0 to 7,999), 22.5 %. The
 * rest are lost to the push's own rolls or find no inhibitor in reach.
 * Measured, not set to a band: `calibration/base-turrets.test.ts` checks the
 * rate it gives.
 */
export const NEXT_TAKEN = 2247;

/**
 * Chance, per 10,000, that a side without the reach of a push goes for its
 * next inhibitor this minute: the pros' ones per minute of open base, 0.11
 * (#1474), over the share of the tries that take one (#1848).
 */
const NEXT_CHANCE = idiv(
	plays.openBase.inhibitors * 60 * SCALE * SCALE,
	plays.openBase.seconds * NEXT_TAKEN,
);

/**
 * Chance, per 10,000, that a side without the reach of a push goes for the
 * base turrets this minute (#1848): the pros took them so 1.8 % of the
 * minutes a lane stood exposed.
 */
const BASE_CHANCE = evenPushChance(
	[towers.baseWithoutReach.turrets, towers.baseWithoutReach.seconds],
	towerChance(TAKE, BASE_TIER, 0),
);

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
