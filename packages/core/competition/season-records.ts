import type { MapSnapshot } from "@rift-legends/contracts";
import { viewMatch } from "../draft/match-view";
import { summarizeGames } from "../draft/summary";
import type { SeriesStage } from "../match/mental";
import { recountCs } from "../match/recount-cs";
import type { Emitted } from "../server/dispatcher";
import { QueryRejection } from "../server/dispatcher";
import { SIM_VERSION } from "../version";
import type { SeasonContent, SeasonSession } from "./handlers";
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
	readonly gold: number;
	readonly damage: number;
	readonly participation: number;
	readonly rating: number;
}

/** What `match.view` reads of a series: the facts and the map of each game. */
export interface SeriesTimeline {
	readonly matches: readonly (readonly Emitted[])[];
	readonly maps: readonly (readonly MapSnapshot[])[];
}

/** The simulation and content a series was played with. */
export interface PlayVersions {
	readonly sim: number;
	readonly content: number;
}

/**
 * What the season keeps of a played series (plan 13, P3): its result and the
 * winner and lines of each game, from its compact facts, for its summary, the
 * team profiles and the pick records (#763). An AI series keeps its fixture,
 * seed and versions to play its timeline again (the same inputs give the same
 * games); the coach AI cannot replay the user's decisions, so the user's
 * series keeps its timeline instead (#649, #726).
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
	readonly versions: PlayVersions;
	readonly timeline?: SeriesTimeline;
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

function recordOf(state: SeasonSession, series: string) {
	const season = state.season;
	const record = season?.records.get(series);
	if (!season || !record)
		return new QueryRejection({ code: "unknown-series", params: { series } });
	return { season, record };
}

/**
 * The timeline of a series: the user's as stored; an AI series' played again,
 * only with the simulation and content it was played with (plan 13, D4).
 */
function timelineOf(state: SeasonSession, series: string) {
	const found = recordOf(state, series);
	if (found instanceof QueryRejection) return found;
	const { season, record } = found;
	if (record.timeline) return recounted(record.timeline, season.content);
	if (
		record.versions.sim !== SIM_VERSION ||
		record.versions.content !== season.content.version
	)
		return new QueryRejection({
			code: "replay-unavailable",
			params: { series },
		});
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

/**
 * A stored timeline with the CS of each snapshot counted again from its facts:
 * one saved before #1174 kept a cosmetic CS (plan 08).
 */
const recounted = (
	timeline: SeriesTimeline,
	content: SeasonContent,
): SeriesTimeline => ({
	matches: timeline.matches,
	maps: timeline.maps.map((snapshots, game) =>
		recountCs(timeline.matches[game] ?? [], snapshots, content.match.rules),
	),
});

/** The summary of a played series, from its record: nothing is played again. */
export function seriesSummary(
	state: SeasonSession,
	{ series }: { series: string },
) {
	const found = recordOf(state, series);
	return found instanceof QueryRejection
		? found
		: summarizeGames(found.record.games);
}

export function seriesMatch(
	state: SeasonSession,
	{ series, game }: { series: string; game: number },
) {
	const timeline = timelineOf(state, series);
	return timeline instanceof QueryRejection
		? timeline
		: viewMatch(timeline, { game });
}
