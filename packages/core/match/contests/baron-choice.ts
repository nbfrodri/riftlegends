import type { Side } from "@rift-legends/contracts";
import { min } from "../../math";
import { CONTEST_IDS, SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import { inhibitorDown, type MatchState, other } from "../state";
import { roll } from "./contest";

// How often the pros take the baron (plan 35, #1254): by the span of the game,
// from 20:00, 25:00 and 30:00 (`plays.baron`).

const MID = 25 * 60;
const LATE = 30 * 60;

const spanOf = (at: number) => (at < MID ? 0 : at < LATE ? 1 : 2);

const firstUp = (state: MatchState) =>
	state.blue.barons + state.red.barons === 0;

/** Chance, per 10,000, that the baron is contested at `at` in a whole minute without a won fight. */
export function baronAlone(state: MatchState, at: number): number {
	const { first, later } = state.context.rules.plays.baron;
	return (firstUp(state) ? first : later)[spanOf(at)];
}

/**
 * Whether `side`, the winner of a fight with `lead` more players up at `at`,
 * goes for the baron that is up or for what comes after it: with the rival's
 * base open and two or more players up, much less often. It draws on its own
 * stream, by the second of the attempt.
 */
export function aimsBaron(
	state: MatchState,
	side: Side,
	lead: number,
	at: number,
) {
	const { seed, game, rules } = state.context;
	const rng = createRng(
		deriveSeed(
			seed,
			SCOPES.match,
			game,
			state.minute,
			CONTEST_IDS.baronChoice,
			at,
		),
	);
	const { first, later, open } = rules.plays.baron.afterFight;
	const shares: readonly number[] = inhibitorDown(state[other(side)], at)
		? open
		: (firstUp(state) ? first : later)[spanOf(at)];
	return roll(rng, shares[min(lead, 3) - 1] ?? 0);
}
