import type { Side } from "@rift-legends/contracts";
import siege from "../../content/real/pro-base.json";
import { min } from "../../math";
import { CONTEST_IDS, SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import { pressesNumbers } from "../conversion-window";
import { inhibitorDown, type MatchState, other } from "../state";
import { roll } from "./contest";
import { minuteDrawFor } from "./siege-chances";
import { triesFor } from "./steal";

// How often the pros take the baron (plan 35, #1254): by the span of the game,
// from 20:00, 25:00 and 30:00 (`plays.baron`).

const MID = 25 * 60;
const LATE = 30 * 60;

const spanOf = (at: number) => (at < MID ? 0 : at < LATE ? 1 : 2);

const firstUp = (state: MatchState) =>
	state.blue.barons + state.red.barons === 0;

/**
 * The side that presses its numbers at `at` (`pressesNumbers`), and whether it
 * has them from picking off a rival (#1982): a team fight leaves a window of
 * its own, so neither its minute nor one with a window open is a pick's.
 */
function pressing(state: MatchState, at: number) {
	const press = pressesNumbers(
		{ blue: state.blue.players, red: state.red.players },
		at,
	);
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
 * Chance, per 10,000, that the baron is contested at `at` in a whole minute out
 * of the window of a team fight: the pros' with nobody pressing his numbers, or
 * after picking off a rival. While the winner of a team fight has more players
 * up only its window takes it, open or not: the pro share of the baron after a
 * fight counts every take in those seconds.
 */
export function baronAlone(state: MatchState, at: number): number {
	const { baron } = state.context.rules.plays;
	const press = pressing(state, at);
	if (press && !press.picked) return 0;
	const { first, later } = press ? baron.afterPick : baron;
	return (firstUp(state) ? first : later)[spanOf(at)];
}

/** Whether the winner of a team fight has more players up at `at`: only its window takes a pit then. */
export function fightPresses(state: MatchState, at: number) {
	const press = pressing(state, at);
	return press !== undefined && !press.picked;
}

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

/** The stream of a pit's choice at the second `at` of the attempt; the elder's is apart. */
function choiceStream(state: MatchState, at: number, elder: readonly 1[] = []) {
	const { seed, game } = state.context;
	const { minute } = state;
	const id = CONTEST_IDS.baronChoice;
	return createRng(
		deriveSeed(seed, SCOPES.match, game, minute, id, at, ...elder),
	);
}

/**
 * Whether `side`, the winner of a fight with `lead` more players up at `at`,
 * goes for the baron that is up or for what comes after it: with the rival's
 * base open the pros nearly always end the game instead (#1951). It draws on
 * its own stream, by the second of the attempt.
 */
export function aimsBaron(
	state: MatchState,
	side: Side,
	lead: number,
	at: number,
) {
	const { first, later } = state.context.rules.plays.baron.afterFight;
	const shares = (firstUp(state) ? first : later)[spanOf(at)];
	const share = inhibitorDown(state[other(side)], at)
		? BARON_OPEN
		: (shares[min(lead, 3) - 1] ?? 0);
	return roll(choiceStream(state, at), triesFor(share, state, side, at));
}

/** As `aimsBaron`, whether it goes for the elder that is up: nearly always, and seldom with the rival's base open (#1951). */
export const aimsElder = (state: MatchState, side: Side, at: number) =>
	roll(
		choiceStream(state, at, [1]),
		inhibitorDown(state[other(side)], at) ? ELDER_OPEN : ELDER_SHUT,
	);
