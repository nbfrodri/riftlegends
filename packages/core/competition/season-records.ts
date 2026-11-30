import { viewMatch } from "../draft/match-view";
import type { SeriesState } from "../draft/series";
import { summarizeSeries } from "../draft/summary";
import type { SeriesStage } from "../match/mental";
import type { Emitted } from "../server/dispatcher";
import { QueryRejection } from "../server/dispatcher";
import type { SeasonSession } from "./handlers";
import {
	type Fearless,
	playSeasonSeries,
	type SeasonFixture,
} from "./season-series";

/** A player's line in a game, as `match.ended` writes it. */
interface GameLine {
	readonly player: string;
	readonly team: string;
	readonly champion: string;
	readonly kills: number;
	readonly deaths: number;
	readonly assists: number;
}

/**
 * What the season keeps of a played series: its result and the winner and
 * lines of each game, for the team profiles and the pick records (#763), plus its fixture and seed to play it again
 * (the same inputs give the same games) when a view asks for its detail.
 * The coach AI cannot replay the user's decisions, so the user's series keeps
 * its final draft state instead (#649).
 */
export interface SeriesRecord {
	readonly id: string;
	readonly competition: string;
	readonly stage: string;
	readonly day: number;
	readonly teams: readonly [string, string];
	readonly score: readonly [number, number];
	readonly winner: string;
	readonly fixture: SeasonFixture;
	readonly seed: number;
	readonly fearless: Fearless;
	/** The stage its mental layer played under (#760). */
	readonly seriesStage: SeriesStage;
	readonly human?: SeriesState;
	readonly games: readonly {
		readonly winner: string;
		readonly duration: number;
		readonly lines: readonly GameLine[];
	}[];
}

export function gamesOf(facts: readonly Emitted[]): SeriesRecord["games"] {
	return facts.flatMap((fact) =>
		fact.type === "match.ended"
			? [
					{
						winner: fact.winner as string,
						duration: fact.duration as number,
						lines: fact.players as readonly GameLine[],
					},
				]
			: [],
	);
}

function replay(state: SeasonSession, series: string) {
	const season = state.season;
	const record = season?.records.get(series);
	if (!season || !record)
		return new QueryRejection({ code: "unknown-series", params: { series } });
	if (record.human) return record.human;
	const played = playSeasonSeries(
		season.content,
		record.fixture,
		record.seed,
		record.fearless,
		record.seriesStage,
	);
	if (!played.ok)
		return new QueryRejection({ code: played.error.code, params: {} });
	return played.state;
}

export function seriesSummary(
	state: SeasonSession,
	{ series }: { series: string },
) {
	const replayed = replay(state, series);
	return replayed instanceof QueryRejection
		? replayed
		: summarizeSeries(replayed.matches);
}

export function seriesMatch(
	state: SeasonSession,
	{ series, game }: { series: string; game: number },
) {
	const replayed = replay(state, series);
	return replayed instanceof QueryRejection
		? replayed
		: viewMatch(replayed, { game });
}
