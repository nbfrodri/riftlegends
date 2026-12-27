import { type MatchEvent, ROLES, type Side } from "@rift-legends/contracts";
import pros from "../../content/real/pro-leads.json";
import { max, min, SCALE } from "../../math";
import { idiv } from "../../math/int";
import { CONTEST_IDS, SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import {
	CONVERSION_TIME,
	type ConversionWindow,
	fightEnd,
	leadAt,
	wonFight,
} from "../conversion-window";
import { inhibitorDown, LANES, type Lane, towersDownAt } from "../map-state";
import { minuteOfSecond, type SidePlayers } from "../player-state";
import { type MatchState, other } from "../state";
import { roll } from "./contest";
import { shareScaled } from "./odds";
import type { Target } from "./structure-fall";

// The winner of a late fight with two players or more up ends the game or not,
// the rival's base still shut (#2073): he chooses once, as the fight ends, by
// the lanes open, the players up, the minute and the time the dead have left,
// and then goes through to the nexus. A siege for each structure on the way stopped three in four of them.

/** Where the spans of `pros.closings` start: before the first, the window goes as far as it can. */
const FROM = 25 * 60;
const SPANS = [FROM, 30 * 60];
const SIDES = ["blue", "red"] as const;
/** Players up that `pros.closings` starts at. */
const LEAD = 2;
/** The dead whose return tells how long the winner has, the third latest, and the seconds he has left in the shares of `pros.closings`. */
const THIRD = 3;
const USUAL_LEFT = 40;
/** Towers down in a lane once its outer, its inner and its base one have fallen. */
const OUTER_DOWN = 1;
const INNER_DOWN = 2;
const BASE_DOWN = 3;

/**
 * Of the fights whose winner goes for the nexus, those that end the game within
 * 60 s, and of the rest, per 10,000: a defence may still come, and a siege of
 * the nexus may follow the inhibitor.
 *
 * Counted in 8,000 games of the real pool (seeds 404,000 to 411,999): 3079 of
 * 3191 and 248 of 6534. In the next 8,000, 32.7 % of the fights that could end
 * the game do, against the 33.3 % of the pros in the same cells.
 */
export const CLOSED = { goes: 9650, rest: 380 } as const;

/**
 * Chance, per 10,000, that a fight won at second `last` with `lead` players up
 * at its end and `open` lanes open is one its winner ends the game after: the
 * pros' share, over what the simulation gets of it. With `over` seconds more
 * than the usual until the third of the dead is back, its odds are the pros'.
 */
export function closingChance(
	open: number,
	lead: number,
	last: number,
	over = 0,
) {
	const { shares, perSecondBp } = pros.closings;
	const span = SPANS.filter((from) => last >= from).length - 1;
	const usual = shares[span]?.[min(lead, 4) - LEAD]?.[min(open, 3)] ?? 0;
	const share = shareScaled(usual, over, perSecondBp);
	return min(
		SCALE,
		max(0, idiv((share - CLOSED.rest) * SCALE, CLOSED.goes - CLOSED.rest)),
	);
}

/** Seconds from `at` until the third latest of the dead of `players` is back, over the usual; none with fewer dead. */
function secondsOver(players: SidePlayers, at: number) {
	const back = ROLES.map((role) => players[role])
		.filter(({ diedAt, respawnAt }) => diedAt <= at && respawnAt > at)
		.map(({ respawnAt }) => respawnAt - at)
		.sort((a, b) => b - a)[THIRD - 1];
	return back === undefined ? 0 : back - USUAL_LEFT;
}

/** Whether the winner of the last fight had, as it ended, the choice to end the game: late, with the rival's base shut. */
export const choseToClose = (state: MatchState, side: Side) =>
	state.fought >= FROM && !inhibitorDown(state[other(side)], state.fought);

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

/** The fight that ends with the last death of `events`, any run of deaths as in the pro data, or none if it has no winner or only one death. */
function endedFight(state: MatchState, events: readonly MatchEvent[]) {
	const deadly = events.filter(({ kills }) => kills.length > 0);
	if (deadly.length === 0) return undefined;
	const last = deadly.map(fightEnd).reduce((a, b) => max(a, b));
	if (last < FROM) return undefined;
	const players = { blue: state.blue.players, red: state.red.players };
	const won = wonFight(players, last + 1);
	if (won?.last !== last) return undefined;
	const deaths = SIDES.flatMap((side) =>
		ROLES.filter((role) => players[side][role].diedAt >= won.since),
	);
	const lead = leadAt(players, won.side, last);
	return deaths.length > 1 ? { ...won, lead } : undefined;
}

/**
 * The window of the winner of the fight that ends in the `events` just applied
 * to `state`, if he goes to end the game: it takes all that is left of a lane
 * and the nexus, with no contest for each (`stepThrough`), in the 60 s after
 * the last death at most. One draw for each fight: a chase that kills again
 * leaves more players up and may turn it into a yes, on the same draw.
 */
export function closeGame(
	state: MatchState,
	events: readonly MatchEvent[],
): ConversionWindow | undefined {
	if (state.window?.closing) return undefined;
	const fight = endedFight(state, events);
	if (!fight || fight.lead < LEAD) return undefined;
	const { side, since, last, lead } = fight;
	const loser = state[other(side)];
	const first = nextIn(furthest(loser, last).down);
	if (!first || inhibitorDown(loser, last)) return undefined;
	const open = LANES.filter(
		(lane) => towersDownAt(loser, lane, last) >= INNER_DOWN,
	).length;
	const { seed, game } = state.context;
	const key = [game, minuteOfSecond(since), CONTEST_IDS.closing, since];
	const rng = createRng(deriveSeed(seed, SCOPES.match, ...key));
	const over = secondsOver(loser.players, last);
	if (!roll(rng, closingChance(open, lead, last, over))) return undefined;
	return {
		side,
		at: last + START[first],
		until: last + CONVERSION_TIME,
		lead,
		started: true,
		through: true,
		closing: true,
	};
}
