import type { MatchEvent, Side } from "@rift-legends/contracts";
import { min, SCALE } from "../../math";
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
import { baronPressure, hasNumbers, NEXUS_LINE, OPEN } from "./reach";
import { structureEvent, target } from "./structures";

// A siege of the nexus (#1951): the rival has an inhibitor down and one of its
// nexus towers falls. With the numbers it nearly always ends the game; against
// defenders who are up it ends in a fight at the base, in the nexus or in
// nothing, as often as the pros'.

/** Seconds from the first nexus tower to the second, and from that one to the nexus: the pros' medians. */
const TOWER_GAP = 4;
const NEXUS_GAP = 10;
/** Seconds a siege that goes through has to end the game. */
const THROUGH_TIME = 60;
/** Seconds from the tower to the fight at the base. */
const FIGHT_GAP = 5;

const SIEGE: MatchCause = { key: "nexusSiege", points: 0 };
const FIGHT: MatchCause = { key: "baseFight", points: 0 };
const THROUGH: MatchCause = { key: "siegeThrough", points: 0 };

/** The nexus tower or the nexus `side` takes at second `at` of the game, marked with why; none with no inhibitor of the rival down. */
function takeNexus(
	state: MatchState,
	side: Side,
	result: Edge,
	at: number,
	why: MatchCause,
): ContestEvent | null {
	const rival = state[other(side)];
	const lane = LANES.find((each) => inhibitorDownIn(rival, each, at));
	const next = lane && target(rival, lane, at, OPEN);
	if (!next) return null;
	const { economy } = state.context.rules;
	return structureEvent(next, lane, side, rival, state.minute, economy, {
		side,
		second: at - gameSecond(state.minute, 0),
		kills: [],
		...withMarks(outcome(result, side), [why]),
	}).event;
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
 * Once a minute, a side with an inhibitor of the rival down may siege the
 * nexus against defenders who are up: more often for the side that wins its
 * pushes. It takes a nexus tower, and `followSiege` says what comes next; with
 * both down already, it takes the nexus if the siege ends the game.
 */
export const nexusSiege: Contest = {
	id: CONTEST_IDS.nexusSiege,
	due: (state) => state.minute >= state.context.rules.conversion.nexusFrom,
	resolve(state, rng, second) {
		const at = gameSecond(state.minute, second);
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
			const event = ends && takeNexus(state, side, result, at, SIEGE);
			if (event) return [event];
		}
		return [];
	},
};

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
 * nexus tower falls, the fight at the base, if its defenders stop it there, or the window of a siege that goes through; one that fails
 * ends the besieger's own window. After that fight, if the besieger won it
 * with fewer deaths, the end of the game as often as the pros.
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
	const tower = events.find((e) => e.kind === "tower" && e.tier === 4);
	return tower ? afterTower(state, tower) : { window };
}

/** What follows `tower`, a nexus tower taken at its second (`followSiege`). */
function afterTower(state: MatchState, { side, second }: MatchEvent): Follow {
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
	const both = nexusTowersDown(state[other(side)], at) >= 2;
	return { window: goesThrough(side, at + (both ? NEXUS_GAP : TOWER_GAP)) };
}

/** One step of a siege that goes through, at second `now` of the game: the nexus tower left or the nexus, with nobody to stop it. */
export function stepThrough(
	state: MatchState,
	window: ConversionWindow,
	now: number,
): { events: ContestEvent[]; window: ConversionWindow | null } {
	const { side } = window;
	const result = edge(state, "siege", {}, undefined, now);
	const event = takeNexus(state, side, result, now, THROUGH);
	if (!event) return { events: [], window: null };
	return {
		events: [event],
		window: event.kind === "nexus" ? null : { ...window, at: now + NEXUS_GAP },
	};
}
