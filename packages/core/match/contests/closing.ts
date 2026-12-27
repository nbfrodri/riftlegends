import type { MatchEvent, Side } from "@rift-legends/contracts";
import pros from "../../content/real/pro-leads.json";
import { max, min, SCALE } from "../../math";
import { idiv } from "../../math/int";
import { CONTEST_IDS, SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import {
	CONVERSION_TIME,
	type ConversionWindow,
	leadAt,
} from "../conversion-window";
import { inhibitorDown, LANES, type Lane, towersDownAt } from "../map-state";
import { minuteOfSecond } from "../player-state";
import { type MatchState, other } from "../state";
import { roll } from "./contest";
import type { Target } from "./structure-fall";

// The winner of a late fight with two players or more up ends the game or not,
// the rival's base still shut (#2073): he chooses once, as the fight ends, by
// the lanes open, the players up and the minute, and then goes through to the
// nexus. A siege for each structure on the way stopped three in four of them.

/** Where the spans of `pros.closings` start: before the first, the window goes as far as it can. */
const SPANS = [25 * 60, 30 * 60];
/** Players up that `pros.closings` starts at. */
const LEAD = 2;
/** Towers down in a lane once its outer, its inner and its base one have fallen. */
const OUTER_DOWN = 1;
const INNER_DOWN = 2;
const BASE_DOWN = 3;

/**
 * Of the fights whose winner goes for the nexus, those that end the game within
 * 60 s, and of the rest, per 10,000: a defence may still come, and a siege of
 * the nexus may follow the inhibitor.
 */
export const CLOSED = { goes: 9500, rest: 300 } as const;

/** Chance, per 10,000, that a fight won at second `fought` with `lead` players up and `open` lanes open is one its winner ends the game after: the pros' share, over what the simulation gets of it. */
export function closingChance(open: number, lead: number, fought: number) {
	const span = SPANS.filter((from) => fought >= from).length - 1;
	const share = pros.closings[span]?.[min(lead, 4) - LEAD]?.[min(open, 3)] ?? 0;
	return min(
		SCALE,
		max(0, idiv((share - CLOSED.rest) * SCALE, CLOSED.goes - CLOSED.rest)),
	);
}

/** Whether the winner of the last fight had, as it ended, the choice to end the game: late, with the rival's base shut. */
export const choseToClose = (state: MatchState, side: Side) =>
	state.fought >= (SPANS[0] ?? 0) &&
	!inhibitorDown(state[other(side)], state.fought);

/** Seconds from the last death to the first structure and from each to the next, up to the nexus towers: the pros' medians. */
const START = { inner: 10, base: 15, inhibitor: 18 } as const;
const NEXT = { inner: 12, base: 3, inhibitor: 9 } as const;

/** The lane of `loser` furthest on at second `at`, by lane order on a tie, and the towers down in it. */
function furthest(loser: MatchState["blue"], at: number) {
	return LANES.map((lane) => ({
		lane,
		down: towersDownAt(loser, lane, at),
	})).reduce((best, next) => (next.down > best.down ? next : best));
}

/** What a lane with `down` towers down has next, or none with its outer one up. */
const nextIn = (down: number) =>
	down >= BASE_DOWN
		? "inhibitor"
		: down === INNER_DOWN
			? "base"
			: down === OUTER_DOWN
				? "inner"
				: undefined;

/** The lane the winner who ends the game goes through at second `at`. */
export const laneToClose = (loser: MatchState["blue"], at: number): Lane =>
	furthest(loser, at).lane;

/** Seconds from the fall of `taken`, before the nexus towers, to the next one. */
export const afterTaking = (taken: Target) =>
	taken.kind === "inhibitor"
		? NEXT.inhibitor
		: taken.kind === "tower" && taken.tier === 2
			? NEXT.inner
			: NEXT.base;

/**
 * The window of the winner of the fight in the `events` just applied to
 * `state`, if he goes to end the game: it takes all that is left of a lane and
 * the nexus, with no contest for each (`stepThrough`), in the 60 s after the
 * last death at most.
 */
export function closeGame(
	state: MatchState,
	events: readonly MatchEvent[],
): ConversionWindow | undefined {
	const { fought, context } = state;
	const side = events.find(({ kind }) => kind === "fight")?.side;
	if (!side || !choseToClose(state, side)) return undefined;
	const players = { blue: state.blue.players, red: state.red.players };
	const lead = leadAt(players, side, fought);
	const loser = state[other(side)];
	const first = nextIn(furthest(loser, fought).down);
	if (lead < LEAD || !first) return undefined;
	const open = LANES.filter(
		(lane) => towersDownAt(loser, lane, fought) >= INNER_DOWN,
	).length;
	const { seed, game } = context;
	const minute = minuteOfSecond(fought);
	const key = [game, minute, CONTEST_IDS.closing, fought];
	const rng = createRng(deriveSeed(seed, SCOPES.match, ...key));
	if (!roll(rng, closingChance(open, lead, fought))) return undefined;
	return {
		side,
		at: fought + START[first],
		until: fought + CONVERSION_TIME,
		lead,
		started: true,
		through: true,
		closing: true,
	};
}
