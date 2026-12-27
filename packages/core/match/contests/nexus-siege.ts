import type { MatchEvent, Side } from "@rift-legends/contracts";
import { max, min, SCALE } from "../../math";
import { idiv } from "../../math/int";
import { CONTEST_IDS, SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng, type Rng } from "../../rng/streams";
import { withMarks } from "../attribution/champion-weights";
import type { MatchCause } from "../cause-keys";
import { type ConversionWindow, fightEnd } from "../conversion-window";
import { planCauses } from "../initiative";
import { inhibitorDownIn } from "../map-state";
import { gameSecond } from "../player-state";
import { upAt } from "../presence";
import {
	inhibitorDown,
	LANES,
	type MatchState,
	nexusTowersDown,
	other,
} from "../state";
import { afterTaking, laneToClose } from "./closing";
import { type Contest, type ContestEvent, roll } from "./contest";
import { type Edge, edge, outcome } from "./edge";
import { fightAt } from "./fights";
import {
	baseFightChance,
	nexusSiegeChance,
	numbersEndChance,
	quietEndChance,
	wonEndChance,
} from "./nexus-chances";
import { defendersFall } from "./nexus-defence";
import { baronPressure, hasNumbers, NEXUS_LINE, OPEN } from "./reach";
import {
	type Loss,
	structureEvent,
	type Target,
	target,
} from "./structure-fall";

// A siege of the nexus (#1951): the rival has an inhibitor down and one of its
// nexus towers falls. With the numbers it nearly always ends the game; against
// defenders who are up it ends in a fight at the base, in the nexus or in
// nothing, as often as the pros'.

/** Seconds from the first nexus tower to the second, and from that one to the nexus: the pros' medians. */
const TOWER_GAP = 4;
const NEXUS_GAP = 10;
/** Seconds a siege that goes through has to end the game. */
const THROUGH_TIME = 60;
/**
 * Seconds from the first tower to the fight at the base. Of the pros' 251
 * sieges fought with defenders up, the median first death comes 5 s after it
 * without the baron, 7 s with it and 6 s in all; 5 s for both is an estimate.
 */
const FIGHT_GAP = 5;

const SIEGE: MatchCause = { key: "nexusSiege", points: 0 };
const FIGHT: MatchCause = { key: "baseFight", points: 0 };
const THROUGH: MatchCause = { key: "siegeThrough", points: 0 };

/** What `side` takes of the rival's base in `lane` at second `at` of the game, marked with why, and what it leaves of him: by default the nexus tower or the nexus, none with no inhibitor down. */
function takeNexus(
	state: MatchState,
	side: Side,
	result: Edge,
	at: number,
	why: MatchCause,
	lane = LANES.find((each) => inhibitorDownIn(state[other(side)], each, at)),
): {
	readonly event: ContestEvent;
	readonly loss: Loss;
	readonly next: Target;
} | null {
	const rival = state[other(side)];
	const next = lane && target(rival, lane, at, OPEN);
	if (!next) return null;
	const { economy } = state.context.rules;
	return {
		...structureEvent(next, lane, side, rival, state.minute, economy, {
			side,
			second: at - gameSecond(state.minute, 0),
			kills: [],
			...withMarks(outcome(result, side), [why]),
		}),
		next,
	};
}

/** Chance, per 10,000, that `side` starts a siege of the nexus at second `at`, if it wins its pushes as often as not. */
function startChance(state: MatchState, side: Side, at: number) {
	const rival = other(side);
	if (!inhibitorDown(state[rival], at) || hasNumbers(state, side, at)) return 0;
	return nexusSiegeChance(
		upAt(state, at)[rival].length,
		baronPressure(state, side, at),
	);
}

/**
 * The siege of the nexus a side with an inhibitor of the rival down starts at
 * second `at` of the game against defenders who are up: more often the side
 * that wins its pushes. It takes a nexus tower, and `followSiege` says what
 * comes next; with both down already, it takes the nexus if the siege ends the
 * game.
 */
function startSiege(state: MatchState, at: number) {
	const { seed, game } = state.context;
	const rng = createRng(
		deriveSeed(seed, SCOPES.match, game, state.minute, CONTEST_IDS.nexusSiege),
	);
	for (const side of ["blue", "red"] as const) {
		const chance = startChance(state, side, at);
		if (chance === 0) continue;
		const plans = planCauses(state, "sidePush");
		const result = edge(state, "siege", plans, undefined, at);
		const wins = outcome(result, side).chance;
		if (!roll(rng, idiv(2 * chance * wins, SCALE))) continue;
		const ends =
			nexusTowersDown(state[other(side)], at) < 2 ||
			roll(rng, quietEndChance(baronPressure(state, side, at)));
		const taken = ends && takeNexus(state, side, result, at, SIEGE);
		if (taken) return taken;
	}
	return null;
}

/**
 * `push`, with the siege of the nexus as the first thing a side presses in the
 * minute, once the nexus can fall: its lanes are pushed on after it. A base
 * that the minute's pushes open is not sieged until the next ones.
 */
export const withNexusSiege = (push: Contest): Contest => ({
	...push,
	resolve(state, rng, second) {
		const late = state.minute >= state.context.rules.conversion.nexusFrom;
		const siege = late && startSiege(state, gameSecond(state.minute, second));
		if (!siege) return push.resolve(state, rng, second);
		const { event, loss } = siege;
		if (event.kind === "nexus") return [event];
		const rival = other(event.side);
		const left = { ...state, [rival]: { ...state[rival], ...loss } };
		return [event, ...push.resolve(left, rng, min(59, second + 1))];
	},
});

/** What a siege leaves: the window that goes on, and the fight at the base with its second of the minute. */
interface Follow {
	readonly window: ConversionWindow | null;
	readonly fight?: { readonly contest: Contest; readonly second: number };
}

/** The fight at the rival's base that stops a siege of `besieger`. */
export const baseFight = (besieger: Side): Contest => ({
	id: CONTEST_IDS.baseFight,
	due: () => true,
	resolve: (state, rng, second) =>
		fightAt(state, rng, second, {
			id: CONTEST_IDS.baseFight,
			zone: `base-${other(besieger)}`,
			marks: [FIGHT],
		}),
});

/** The window of `side`, from second `at`, to take what is left up to the nexus. */
const goesThrough = (side: Side, at: number): ConversionWindow => ({
	side,
	at,
	until: at + THROUGH_TIME,
	lead: 1,
	started: true,
	through: true,
});

/** The stream of what a siege or a fight of `id` ends in, by its second of the game. */
function endStream(state: MatchState, id: number, at: number): Rng {
	const { seed, game } = state.context;
	return createRng(deriveSeed(seed, SCOPES.match, game, state.minute, id, at));
}

/** The side whose siege `event` is the fight of, if it won it with fewer deaths. */
function wonAtBase(state: MatchState, event: MatchEvent): Side | null {
	const { side } = event;
	if (event.kind !== "fight" || event.zone !== `base-${other(side)}`)
		return null;
	const own = Object.values(state.context[side].players);
	const lost = event.kills.filter(({ victim }) => own.includes(victim)).length;
	return 2 * lost < event.kills.length ? side : null;
}

/**
 * What follows the `events` just applied to `state`, by its window: after a
 * nexus tower falls, the fight at the base, if its defenders stop it there, or
 * the window of a siege that goes through; one that fails ends the besieger's
 * own window. After that fight, if the besieger won it with fewer deaths, the
 * end of the game as often as the pros.
 */
export function followSiege(
	state: MatchState,
	events: readonly MatchEvent[],
): Follow {
	const { window } = state;
	if (state.winner !== null || window?.through) return { window };
	const fight = events.find((event) => wonAtBase(state, event));
	if (fight) {
		const last = fightEnd(fight);
		const rng = endStream(state, CONTEST_IDS.baseFight, last);
		const ends = roll(
			rng,
			wonEndChance(baronPressure(state, fight.side, last)),
		);
		return {
			window: ends ? goesThrough(fight.side, last + TOWER_GAP) : window,
		};
	}
	const [tower, ...more] = events.filter(isNexusTower);
	if (!tower) return { window };
	const last = more.filter(({ side }) => side === tower.side).at(-1) ?? tower;
	return afterTower(state, tower, gameSecond(state.minute, last.second));
}

const isNexusTower = (e: MatchEvent) => e.kind === "tower" && e.tier === 4;

/**
 * What follows `tower`, a nexus tower taken at its second (`followSiege`), if
 * the last one the same push takes falls at second `last` of the game: what is
 * left waits for that one.
 */
function afterTower(
	state: MatchState,
	{ side, second }: MatchEvent,
	last: number,
): Follow {
	const at = gameSecond(state.minute, second);
	const rng = endStream(state, CONTEST_IDS.nexusSiege, at);
	const buffed = baronPressure(state, side, at);
	const numbers = hasNumbers(state, side, at);
	const failed = state.window?.side === side ? null : state.window;
	if (!numbers && roll(rng, baseFightChance(buffed)))
		return {
			window: failed,
			fight: { contest: baseFight(side), second: min(59, second + FIGHT_GAP) },
		};
	const chance = numbers
		? numbersEndChance(hasNumbers(state, side, at + NEXUS_LINE))
		: quietEndChance(buffed);
	if (!roll(rng, chance)) return { window: failed };
	return { window: goesThrough(side, last + TOWER_GAP) };
}

/**
 * One step of a siege that goes through, at second `now` of the game: what is
 * left of a lane, if it started with the base shut (`closeGame`), the nexus
 * tower left or the nexus, with no contest for it. The nexus waits
 * `NEXUS_GAP` from the last tower, whoever took it: a push of the minute takes
 * some. `stepWindow` has ended it if the besieger has nobody up.
 */
export function stepThrough(
	state: MatchState,
	window: ConversionWindow,
	now: number,
): { events: ContestEvent[]; window: ConversionWindow | null } {
	const { side } = window;
	const result = edge(state, "siege", {}, undefined, now);
	const rival = state[other(side)];
	const shut = window.closing && !inhibitorDown(rival, now);
	const lane = shut ? laneToClose(rival, now) : undefined;
	const taken = takeNexus(state, side, result, now, THROUGH, lane);
	if (!taken) return { events: [], window: null };
	const { loss, next } = taken;
	// The defenders fall as he reaches the nexus (#2073).
	const fallen = shut ? [] : defendersFall(state, window, now, result);
	const left = shut ? window : { ...window, defended: true };
	// They spend once what both tell: the kills do.
	const { spent, ...unspent } = taken.event;
	const event = fallen.length > 0 ? unspent : taken.event;
	if (event.kind !== "nexus") {
		const towers = nexusTowersDown(loss, now) < 2 ? TOWER_GAP : NEXUS_GAP;
		const at = now + (shut ? afterTaking(next) : towers);
		return { events: [...fallen, event], window: { ...left, at } };
	}
	const [first, second] = rival.nexusTowerFalls;
	const ready = max(first.second, second.second) + NEXUS_GAP;
	return now < ready
		? { events: fallen, window: { ...left, at: ready } }
		: { events: [...fallen, event], window: null };
}
