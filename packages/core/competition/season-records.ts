import type { MapSnapshot } from "@rift-legends/contracts";
import { viewMatch } from "../draft/match-view";
import { summarizeGames } from "../draft/summary";
import type { SeriesStage } from "../match/mental";
import { recountCs } from "../match/recount-cs";
import type { Emitted } from "../server/dispatcher";
import { QueryRejection } from "../server/dispatcher";
import { SIM_VERSION } from "../version";
import type { RunningSeason, SeasonContent, SeasonSession } from "./handlers";
import {
	type Fearless,
	lineupContent,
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
	if (record.timeline)
		return withPlayedCs(record.timeline, season.content, record.versions.sim);
	if (
		record.versions.sim !== SIM_VERSION ||
		record.versions.content !== season.content.version
	)
		return new QueryRejection({
			code: "replay-unavailable",
			params: { series },
		});
	return replayed(season, record);
}

/**
 * The last AI series played again in each season (#1776): its screen asks for
 * every map, and each map used to play the whole series again. Only one
 * series is kept, and only its facts and maps, so memory stays small; a season
 * state replaced by a command drops it. The record and the content fix what a
 * replay plays, so a kept timeline is the one it would play again.
 */
const lastReplays = new WeakMap<
	RunningSeason,
	{ readonly record: SeriesRecord; readonly timeline: SeriesTimeline }
>();

/** The same starters play every game of a series. A later transfer can
 * change either lineup, even leaving a former starter without a club. */
function replayContent(set: SeasonContent, record: SeriesRecord) {
	if (!set.roster?.players) return set;
	const teams = new Map(
		record.games[0]?.lines.map((line) => [line.player, line.team]),
	);
	const players = set.roster.original.content.players.flatMap((player) => {
		const team = teams.get(player.id);
		return team === undefined ? [] : [{ ...player, team }];
	});
	return lineupContent(set.roster.original, players);
}

function replayed(season: RunningSeason, record: SeriesRecord) {
	const kept = lastReplays.get(season);
	if (kept?.record === record) return kept.timeline;
	const played = playSeasonSeries(
		replayContent(season.content, record),
		record.fixture,
		record.seed,
		record.fearless,
		record.seriesStage,
	);
	if (!played.ok)
		return new QueryRejection({ code: played.error.code, params: {} });
	const { matches, maps } = played.state;
	lastReplays.set(season, { record, timeline: { matches, maps } });
	return { matches, maps };
}

/**
 * The first simulation whose every saved snapshot has the CS of the game.
 * #1174 came without a new version, so some games of 38 still have the
 * cosmetic one; counting again those that do not gives the same CS.
 */
const CS_SAVED_SINCE = 39;

/**
 * A stored timeline with the CS each game was played with. Since #1174 it is
 * the saved one, whatever version the series ended with: an update can come
 * between two of its maps (#1869). Before, it is counted from the facts.
 */
function withPlayedCs(
	timeline: SeriesTimeline,
	content: SeasonContent,
	sim: number,
): SeriesTimeline {
	if (sim >= CS_SAVED_SINCE) return timeline;
	return {
		matches: timeline.matches,
		maps: timeline.maps.map((snapshots, game) =>
			recountCs(
				timeline.matches[game] ?? [],
				snapshots,
				content.match.rules,
				sim,
			),
		),
	};
}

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
