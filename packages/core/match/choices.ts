import type { MatchEvent, Side } from "@rift-legends/contracts";
import { max } from "../math";
import {
	CONVERSION_TIME,
	fightEnd,
	lastRun,
	leadAt,
} from "./conversion-window";
import type { MatchState } from "./state";

// Whose the next baron is (#2073), told apart as the pros' are
// (`tools/data-pipeline/timeline-baron-takes.ts`). A team fight or a lone kill
// that, with the baron up, leaves its side with more players up is a choice:
// its side goes for it or leaves it once, in the minute after it, whether the
// rival is back or not; a lone kill in the minute of such a fight is part of
// it. A baron belongs to the last choice before it, and away from them it falls
// at a rate.

/** A team fight, or a lone kill, with the baron up that leaves `side` with more players up, by the second `at` of its last death. */
export interface Choice {
	readonly side: Side;
	readonly at: number;
	readonly team: boolean;
}

/** Whether `second` is in the minute after `choice`. */
const holds = ({ at }: Choice, second: number) =>
	at < second && second <= at + CONVERSION_TIME;

/** The choice of `state` a baron at `second` belongs to, the last one before it, or none. */
export const choiceAt = (state: MatchState, second: number) =>
	state.choices.filter((choice) => holds(choice, second)).at(-1);

/** Second of the last death of `events`, or 0. */
const lastDeath = (events: readonly MatchEvent[]) =>
	events
		.filter(({ kills }) => kills.length > 0)
		.map(fightEnd)
		.reduce((a, b) => max(a, b), 0);

/** The choice the deaths of the `events` just applied to `state` end in, if any. */
export function choiceIn(
	state: MatchState,
	events: readonly MatchEvent[],
): Choice | undefined {
	const at = lastDeath(events);
	return at > 0 ? state.choices.find((choice) => choice.at === at) : undefined;
}

/** `state` with the choice of the run of deaths that the `events` just applied to it end, in place of the one it had before them. */
export function withChoices(
	state: MatchState,
	events: readonly MatchEvent[],
): MatchState {
	const at = lastDeath(events);
	const players = { blue: state.blue.players, red: state.red.players };
	const run = at > 0 ? lastRun(players) : undefined;
	if (run?.last !== at) return state;
	const before = state.choices.filter((choice) => choice.at < run.first);
	const side: Side = run.balance > 0 ? "blue" : "red";
	const team = run.deaths > 1;
	const part = before.some((choice) => choice.team && holds(choice, at));
	const chooses =
		state.objectives.baron <= at &&
		run.balance !== 0 &&
		leadAt(players, side, at) > 0 &&
		(team || !part);
	return {
		...state,
		choices: [...before, ...(chooses ? [{ side, at, team }] : [])],
	};
}
