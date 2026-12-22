import type { AiOfTeam } from "@rift-legends/contracts";
import { aiStep } from "../draft/ai-step";
import {
	type SeriesConfig,
	type SeriesState,
	WINS_NEEDED,
} from "../draft/series";
import { priorityTeam } from "../draft/sides";
import { ODDS_SAMPLES, type OddsMoment, oddsSeeds } from "./seeds";

/** The games one estimate can simulate at most: every series a whole Bo5 (W6). */
export const MAX_ODDS_GAMES = ODDS_SAMPLES * (2 * WINS_NEEDED.bo5 - 1);

/** Wins in the order of the series' teams. */
type Wins = readonly [number, number];

/**
 * What the samples simulated so far gave. It is the exact estimate: only the
 * analyst's range may leave the core (plan 37, R5).
 */
export interface Odds {
	readonly samples: number;
	/** Games simulated, the cost of the estimate. */
	readonly games: number;
	/** Series won by each team; both 0 when only a game is estimated. */
	readonly series: Wins;
	/** Wins of the game the samples start with. */
	readonly game: Wins;
}

type OnSeries = SeriesState & { readonly config: SeriesConfig };

/** The series in play, with the coach on each side the user plays. */
function coached(state: SeriesState): OnSeries {
	const { config } = state;
	if (!config || state.phase === "over") {
		throw new RangeError("There is no series on to estimate");
	}
	const coachOf = (index: 0 | 1): AiOfTeam => config.ai?.[index] ?? "coach";
	return { ...state, config: { ...config, ai: [coachOf(0), coachOf(1)] } };
}

const reseed = (state: OnSeries, seed: number): OnSeries => ({
	...state,
	config: { ...state.config, seed },
});

/** The current game back at its first side choice, whose priority `seed` may draw. */
function undrafted(state: OnSeries, seed: number): OnSeries {
	const reseeded = reseed(state, seed);
	return {
		...reseeded,
		phase: "side",
		chooser: priorityTeam(reseeded.config, state.outcomes),
		choices: [],
		draft: null,
	};
}

/** Plays until the series or its current game ends, the AI on both sides. */
function playOut(start: SeriesState, until: "series" | "game"): SeriesState {
	let state = start;
	while (
		state.phase !== "over" &&
		(until === "series" || state.game === start.game)
	) {
		const step = aiStep(state);
		if (!step.ok) throw new Error(`Sample rejected: ${step.error.code}`);
		state = step.state;
	}
	return state;
}

const addWin = ([first, second]: Wins, firstWon: boolean): Wins =>
	firstWon ? [first + 1, second] : [first, second + 1];

/** Simulates the samples and gives the running odds after each one. */
function* sample(
	state: SeriesState,
	series: string,
	moment: OddsMoment,
	until: "series" | "game",
): Generator<Odds, void> {
	const start = coached(state);
	const { config, game, outcomes } = start;
	const [first] = config.teams;
	const from = moment === "beforeDraft" ? undrafted : reseed;
	let odds: Odds = { samples: 0, games: 0, series: [0, 0], game: [0, 0] };
	for (const seed of oddsSeeds({ series, game, moment })) {
		const end = playOut(from(start, seed), until);
		odds = {
			samples: odds.samples + 1,
			games: odds.games + end.outcomes.length - outcomes.length,
			series:
				until === "series"
					? addWin(odds.series, end.wins[0] > end.wins[1])
					: odds.series,
			game: addWin(odds.game, end.outcomes[game - 1]?.winner === first),
		};
		yield odds;
	}
}

/**
 * The odds of winning a series (plan 37), from the start of its current game
 * on: the AI drafts for both teams. `state` is the series as its mode starts
 * it; its seed, which decides the real result, is never read. `series` is a
 * stable id of it. Each step simulates one more series, so the caller can stop
 * or let other work in between two of them.
 */
export const seriesOdds = (state: SeriesState, series: string) =>
	sample(state, series, "beforeDraft", "series");

/**
 * The odds of winning the current game: with new drafts of the AI, or with the
 * draft both teams have finished. For game 1, `beforeDraft` repeats the `game`
 * of `seriesOdds`, sample by sample.
 */
export function gameOdds(
	state: SeriesState,
	series: string,
	moment: OddsMoment,
): Generator<Odds, void> {
	if (moment === "afterDraft" && state.phase !== "result") {
		throw new RangeError("The game has no finished draft to estimate");
	}
	return sample(state, series, moment, "game");
}

/** Runs an estimate to its last sample. */
export function finalOdds(odds: Iterable<Odds>): Odds {
	let last: Odds | undefined;
	for (const running of odds) last = running;
	if (!last) throw new RangeError("An estimate without samples");
	return last;
}
