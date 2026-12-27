import type { Side } from "@rift-legends/contracts";
import pros from "../../content/real/pro-barons.json";
import siege from "../../content/real/pro-base.json";
import leads from "../../content/real/pro-leads.json";
import { max, min, SCALE } from "../../math";
import { idiv } from "../../math/int";
import { CONTEST_IDS, SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import { leadAt, pressesNumbers, wonFight } from "../conversion-window";
import { isAlive, minuteOfSecond } from "../player-state";
import { inhibitorDown, type MatchState, other } from "../state";
import { baronOrder, byPickersGold, byWinnersGold } from "./baron-gold";
import { roll } from "./contest";
import { drawFor, minuteDrawFor } from "./siege-chances";
import { triesFor } from "./steal";

// How often the pros take the baron (plan 35, #1254, #2005), from
// `pro-barons.json`: the winner of a team fight chooses once whether he goes for
// it, and away from the minute after one it falls at a rate.

/** Where the spans of the first baron start after 20:00, and the one of the later. */
const FIRST_SPANS = [21 * 60, 24 * 60, 25 * 60, 30 * 60];
const LATER_SPANS = [30 * 60];

const spanOf = (starts: readonly number[], at: number) =>
	starts.filter((from) => at >= from).length;

const firstUp = (state: MatchState) => baronOrder(state) === "first";

const playersOf = (state: MatchState) => ({
	blue: state.blue.players,
	red: state.red.players,
});

/**
 * The side that presses its numbers at `at` (`pressesNumbers`), and whether it
 * has them from picking off a rival (#1982): a team fight leaves a window of
 * its own, so neither its minute nor one with a window open is a pick's.
 */
function pressing(state: MatchState, at: number) {
	const press = pressesNumbers(playersOf(state), at);
	if (!press) return undefined;
	return {
		side: press.side,
		picked: !state.window && state.fought < press.since,
	};
}

/** The side that has more players up at `at` from picking off a rival. */
export function pickedOff(state: MatchState, at: number): Side | undefined {
	const press = pressing(state, at);
	return press?.picked ? press.side : undefined;
}

/**
 * Barons taken away from a team fight for each draw with that chance, per
 * 10,000 (`drawFor`): over one, for the ultimates ready raise it (`pitChance`).
 *
 * Counted as the pros' (`tools/data-pipeline/timeline-baron-takes.ts`) in 8,000
 * games of the real pool (seeds 404,000 to 411,999), after a pick by the gold and
 * the jungler (#2073). Taken: 1472 and 1661 quiet ones and 1585 and 848 after a
 * pick, 1.03, 1.23, 1.21 and 1.30 times what the pros would with the constants
 * of #2069. In the next 8,000 games, 1.07, 0.95, 1.00 and 0.95; the first took
 * both counts, once.
 */
export const RATE_GOT = {
	quiet: { first: 11_640, later: 12_684 },
	picked: { first: 18_600, later: 14_830 },
} as const;

/** Whether the last team fight ended in the minute before `at` with more of its winner's players up: he chose then. */
function chosen(state: MatchState, at: number) {
	const players = playersOf(state);
	const won = wonFight(players, at);
	return (
		won !== null &&
		state.fought >= won.since &&
		leadAt(players, won.side, won.last) > 0
	);
}

/** Whether the jungler of `side`'s rival is dead at `at`: nobody smites the baron away (#2073). */
export const junglerDown = (state: MatchState, side: Side, at: number) =>
	!isAlive(state, other(side), "jungle", at);

/** `chance`, per 10,000, of the baron after `side` picks off a rival, by whether it was the jungler: the pros' rate, 1.73 times as much with him dead (#2073). */
function byJungler(state: MatchState, side: Side, at: number, chance: number) {
	const { restBp, junglerBp } = leads.baronAfterPick;
	const rest = idiv(chance * restBp, SCALE);
	return junglerDown(state, side, at) ? idiv(rest * junglerBp, SCALE) : rest;
}

/**
 * Chance, per 10,000, that the baron is contested at `at` in a whole minute out
 * of the window of a team fight: the pros' with nobody pressing his numbers, or
 * after picking off a rival, there more or less often by its gold (#2069) and
 * by whether he was the jungler (#2073). In
 * the minute after a team fight only the window of its winner takes it, open or
 * not and level again or not: the pros' share of the baron after a fight counts
 * every take in it (#2005).
 */
export function baronAlone(state: MatchState, at: number): number {
	const press = pressing(state, at);
	if (chosen(state, at) || press?.picked === false) return 0;
	const kind = press ? "picked" : "quiet";
	const order = baronOrder(state);
	const span = spanOf(order === "first" ? FIRST_SPANS : LATER_SPANS, at);
	const chance = pros[kind][order][span]?.perMinuteBp ?? 0;
	const draw = drawFor([chance, SCALE], RATE_GOT[kind][order]);
	if (!press) return draw;
	const picked = byPickersGold(state, press.side, draw);
	return min(SCALE, byJungler(state, press.side, at, picked));
}

/** The winner of a team fight while he has more players up at `at`. */
export function fightWinner(state: MatchState, at: number): Side | undefined {
	const press = pressing(state, at);
	return press && !press.picked ? press.side : undefined;
}

/** Whether the winner of a team fight has more players up at `at`: only its window takes a pit then. */
export const fightPresses = (state: MatchState, at: number) =>
	fightWinner(state, at) !== undefined;

/**
 * Takes of a baron and an elder for each try with those numbers, per 10,000
 * (`drawFor`): an attempt is not a minute.
 *
 * Taken: 38 barons in 30,762 s, and 18 elders in 9334 s with the base open and
 * 168 in 10,315 with it shut, which measure 20,032 ± 3250, 6929 ± 1633 and
 * 11,181 ± 863.
 */
const PIT_GOT = { baron: 16_340, elderOpen: 9600, elderShut: 10_572 } as const;

/** Chance, per 10,000, that the winner of a fight goes for `pit` in an attempt of its window: the pros' takes a minute (#1951). */
const pitTry = (pit: keyof typeof PIT_GOT) =>
	minuteDrawFor(siege.pits[pit], PIT_GOT[pit]);
const BARON_OPEN = pitTry("baron");
const ELDER_OPEN = pitTry("elderOpen");
const ELDER_SHUT = pitTry("elderShut");

/**
 * Barons taken for each fight whose winner goes for one, per 10,000, with one,
 * two and three or more players up (`drawFor`): he may press nothing, end the
 * game first or lose the pit.
 *
 * Counted in 4,000 games of the real pool (seeds 12,000 to 15,999). Taken: 131,
 * 742 and 1541, which measure 4199 ± 367,
 * 5824 ± 214 and 7053 ± 180.
 */
const FIGHT_GOT = [4199, 5824, 7053] as const;

/** The barons and fights of `lead` among the first ones, every span together. */
const allSpans = (lead: number) =>
	[0, 1].map((i) =>
		pros.fights.first.reduce((sum, cells) => sum + (cells[lead]?.[i] ?? 0), 0),
	);
/** The first barons by the players up; with one, 4 to 53 fights won a span but for the longest one, and 8 to 22 % in each: they go together, 44 in 371. */
const FIRST_FIGHTS = pros.fights.first.map(([, two, three]) => [
	allSpans(0),
	two,
	three,
]);

/** Chance, per 10,000, that `side` goes for the baron after the team fight it has just won, the rival's base shut: the pros' share, by the players it left up and, with the first one, by its gold (#2073). */
function afterFight(state: MatchState, side: Side) {
	const lead = leadAt(playersOf(state), side, state.fought);
	const index = max(1, min(lead, 3)) - 1;
	const got = FIGHT_GOT[index];
	if (!firstUp(state)) return drawFor(pros.fights.later[index] ?? [], got);
	const cells = FIRST_FIGHTS[spanOf(FIRST_SPANS, state.fought)];
	const share = byWinnersGold(state, side, drawFor(cells?.[index] ?? []));
	return drawFor([share, SCALE], got);
}

/** The stream of a pit's choice at second `at` of the game; the elder's is apart. */
function choiceStream(state: MatchState, at: number, elder: readonly 1[] = []) {
	const { seed, game } = state.context;
	const minute = minuteOfSecond(at);
	const id = CONTEST_IDS.baronChoice;
	return createRng(
		deriveSeed(seed, SCOPES.match, game, minute, id, at, ...elder),
	);
}

/**
 * Whether `side`, the winner of a fight, goes at `at` for the baron that is up
 * or for what comes after it. It chooses once per fight, on a stream of its own
 * by the second the fight ended (#2005): the wait before each attempt is not
 * another chance. With the rival's base open the pros nearly always end the
 * game instead, and each attempt draws (#1951).
 */
export function aimsBaron(state: MatchState, side: Side, at: number) {
	const open = inhibitorDown(state[other(side)], at);
	const share = open ? BARON_OPEN : afterFight(state, side);
	return roll(
		choiceStream(state, open ? at : state.fought),
		triesFor(share, state, side, at),
	);
}

/** As `aimsBaron`, whether it goes for the elder that is up: nearly always, and seldom with the rival's base open (#1951). */
export const aimsElder = (state: MatchState, side: Side, at: number) =>
	roll(
		choiceStream(state, at, [1]),
		inhibitorDown(state[other(side)], at) ? ELDER_OPEN : ELDER_SHUT,
	);
