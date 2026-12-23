import type { AiOfTeam, TeamStrategy } from "@rift-legends/contracts";
import { resultStep } from "../draft/ai-step";
import {
	type MaplessSeries,
	playForResult,
	type SeriesConfig,
	type SeriesState,
	WINS_NEEDED,
} from "../draft/series";
import { priorityTeam } from "../draft/sides";
import type { Outcome } from "../server/dispatcher";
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

const NO_SAMPLES: Odds = {
	samples: 0,
	games: 0,
	series: [0, 0],
	game: [0, 0],
};

type OnSeries = SeriesState & { readonly config: SeriesConfig };

function inPlay(state: SeriesState): OnSeries {
	const { config } = state;
	if (!config || state.phase === "over") {
		throw new RangeError("There is no series on to estimate");
	}
	return { ...state, config };
}

const reseed = (state: OnSeries, seed: number): OnSeries => ({
	...state,
	config: { ...state.config, seed },
});

/**
 * The current game back at its first side choice, whose priority `seed` may
 * draw, with the coach on each side the user plays.
 */
function undrafted(state: OnSeries, seed: number): OnSeries {
	const coachOf = (index: 0 | 1): AiOfTeam =>
		state.config.ai?.[index] ?? "coach";
	const config = {
		...state.config,
		seed,
		ai: [coachOf(0), coachOf(1)] as const,
	};
	return {
		...state,
		config,
		phase: "side",
		chooser: priorityTeam(config, state.outcomes),
		choices: [],
		draft: null,
	};
}

function accepted(step: Outcome<MaplessSeries>): MaplessSeries {
	if (!step.ok) throw new Error(`Sample rejected: ${step.error.code}`);
	return step.state;
}

/** Plays until the series or its current game ends, the AI on both sides. */
function playOut(
	start: MaplessSeries,
	until: "series" | "game",
): MaplessSeries {
	let state = start;
	while (
		state.phase !== "over" &&
		(until === "series" || state.game === start.game)
	) {
		state = accepted(resultStep(state));
	}
	return state;
}

const addWin = ([first, second]: Wins, firstWon: boolean): Wins =>
	firstWon ? [first + 1, second] : [first, second + 1];

/** Simulates the samples `from` lacks and gives the running odds after each. */
function* sample(
	start: OnSeries,
	key: { readonly series: string; readonly moment: OddsMoment },
	until: "series" | "game",
	play: (seed: number) => MaplessSeries,
	from: Odds = NO_SAMPLES,
): Generator<Odds, void> {
	const { config, game, outcomes } = start;
	const [first] = config.teams;
	let odds = from;
	for (const seed of oddsSeeds({ ...key, game }).slice(odds.samples)) {
		const end = play(seed);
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

/** New drafts of the current game by the AI, played until `until` ends. */
function sampleDrafts(
	state: SeriesState,
	series: string,
	until: "series" | "game",
	from?: Odds,
) {
	const start = inPlay(state);
	return sample(
		start,
		{ series, moment: "beforeDraft" },
		until,
		(seed) => playOut(undrafted(start, seed), until),
		from,
	);
}

/**
 * The odds of winning a series (plan 37), from the start of its current game
 * on: the AI drafts for both teams. `state` is the series as its mode starts
 * it; its seed, which decides the real result, is never read. `series` is a
 * stable id of it. Each step simulates one more series, so the caller can stop
 * or let other work in between two of them, and go on later `from` the last.
 */
export const seriesOdds = (state: SeriesState, series: string, from?: Odds) =>
	sampleDrafts(state, series, "series", from);

/**
 * The odds of winning the current game: with new drafts of the AI, or with the
 * draft both teams have finished and the strategy the user sends, as
 * `match.play` takes it. For game 1, `beforeDraft` repeats the `game` of
 * `seriesOdds`, sample by sample.
 */
export function gameOdds(
	state: SeriesState,
	series: string,
	moment: "beforeDraft",
): Generator<Odds, void>;
export function gameOdds(
	state: SeriesState,
	series: string,
	moment: "afterDraft",
	strategy?: TeamStrategy,
): Generator<Odds, void>;
export function gameOdds(
	state: SeriesState,
	series: string,
	moment: OddsMoment,
	strategy?: TeamStrategy,
): Generator<Odds, void> {
	if (moment === "beforeDraft") return sampleDrafts(state, series, "game");
	if (state.phase !== "result") {
		throw new RangeError("The game has no finished draft to estimate");
	}
	const start = inPlay(state);
	return sample(start, { series, moment }, "game", (seed) =>
		accepted(playForResult(reseed(start, seed), { strategy })),
	);
}

/** Runs an estimate to its last sample. */
export function finalOdds(odds: Iterable<Odds>): Odds {
	let last: Odds | undefined;
	for (const running of odds) last = running;
	if (!last) throw new RangeError("An estimate without samples");
	return last;
}

/**
 * `gameOdds` before the draft from a stopped estimate of the game, or of the
 * series when it is game 1: both draw the same seeds.
 */
export const resumeGameOdds = (
	state: SeriesState,
	series: string,
	from: Odds,
) =>
	sampleDrafts(state, series, "game", {
		...from,
		games: from.samples,
		series: [0, 0],
	});
