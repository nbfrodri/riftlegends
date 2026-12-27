import type { MapSnapshot } from "@rift-legends/contracts";
import { viewMatch } from "../draft/match-view";
import { summarizeGames } from "../draft/summary";
import type { SeriesStage } from "../match/mental";
import { recountCs } from "../match/recount-cs";
import type { Emitted } from "../server/dispatcher";
import { QueryRejection } from "../server/dispatcher";
import { SIM_VERSION } from "../version";
import type { SeasonContent, SeasonSession } from "./handlers";
import { type PlayerChanges, withChanges } from "./player-changes";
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
	/** What its starters had that day unlike the career's content (#1595). */
	readonly starters?: readonly PlayerChanges[];
	/**
	 * The chemistry was cut to its lineups' pairs. Absent in the others, and in
	 * those of before it was kept (#1595).
	 */
	readonly lineupChemistry?: boolean;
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

/** A series and, for one of a closed season, the year it was played in. */
interface SeriesRef {
	readonly series: string;
	readonly season?: number | undefined;
}

export const unknownSeries = (series: string) =>
	new QueryRejection({ code: "unknown-series", params: { series } });

/** The core only has the series of the season in play (#1595). */
function recordOf(state: SeasonSession, { series, season: year }: SeriesRef) {
	const { season } = state;
	const record = season?.records.get(series);
	if (!season || !record || (year ?? season.year) !== season.year)
		return unknownSeries(series);
	return { season, record };
}

const unavailable = ({ id: series }: SeriesRecord) =>
	new QueryRejection({ code: "replay-unavailable", params: { series } });

/**
 * The timeline of a series: the user's as stored; an AI series' played again,
 * only with the simulation and content it was played with (plan 13, D4).
 * `owner` keeps the last one played again.
 */
function timelineOf(
	content: SeasonContent,
	record: SeriesRecord,
	owner: object,
) {
	const { timeline, versions } = record;
	if (timeline) return withPlayedCs(timeline, content, versions.sim);
	if (versions.sim !== SIM_VERSION || versions.content !== content.version)
		return unavailable(record);
	return replayed(content, record, owner);
}

/**
 * The last AI series played again in each season (#1776): its screen asks for
 * every map, and each map used to play the whole series again. Only one
 * series is kept, and only its facts and maps, so memory stays small; a season
 * state replaced by a command drops it. The record and the content fix what a
 * replay plays, so a kept timeline is the one it would play again. The series
 * of closed seasons share the one of the career's content (#1595).
 */
const lastReplays = new WeakMap<
	object,
	{ readonly record: SeriesRecord; readonly timeline: SeriesTimeline }
>();

/**
 * The content a series was played with. The same starters play every game of
 * a series; since then any of them may have changed club, or have none, and
 * have other attributes.
 */
function replayContent(
	set: SeasonContent,
	record: SeriesRecord,
	lineupChemistry: boolean,
) {
	const original = set.roster?.original ?? set;
	const teams = new Map(
		record.games[0]?.lines.map((line) => [line.player, line.team]),
	);
	const then = withChanges(original, record.starters);
	const players = then.content.players.flatMap((player) => {
		const team = teams.get(player.id);
		return team === undefined ? [] : [{ ...player, team }];
	});
	return lineupChemistry
		? lineupContent(then, players)
		: { content: { ...then.content, players }, match: then.match };
}

/** What each game was, without the figures worked out from it, as the rating. */
const resultOf = (games: SeriesRecord["games"]) =>
	JSON.stringify(
		games.map(({ winner, duration, lines }) => [
			winner,
			duration,
			lines.map((line) => [
				line.player,
				line.champion,
				line.kills,
				line.deaths,
				line.assists,
				line.gold,
				line.damage,
			]),
		]),
	);

/**
 * Plays the series again. A replay that is not the series the record tells is
 * never shown, whatever the reason (#1595).
 */
function replayed(content: SeasonContent, record: SeriesRecord, owner: object) {
	const kept = lastReplays.get(owner);
	if (kept?.record === record) return kept.timeline;
	// A record without the mark may be of before it was kept.
	for (const cut of record.lineupChemistry ? [true] : [false, true]) {
		const played = playSeasonSeries(
			replayContent(content, record, cut),
			record.fixture,
			record.seed,
			record.fearless,
			record.seriesStage,
		);
		if (!played.ok)
			return new QueryRejection({ code: played.error.code, params: {} });
		const { matches, maps } = played.state;
		if (resultOf(gamesOf(matches.flat())) !== resultOf(record.games)) continue;
		lastReplays.set(owner, { record, timeline: { matches, maps } });
		return { matches, maps };
	}
	return unavailable(record);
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
export function seriesSummary(state: SeasonSession, params: SeriesRef) {
	const found = recordOf(state, params);
	return found instanceof QueryRejection
		? found
		: closedSeriesSummary(found.record);
}

export function seriesMatch(
	state: SeasonSession,
	params: SeriesRef & { readonly game: number },
) {
	const found = recordOf(state, params);
	if (found instanceof QueryRejection) return found;
	const { season, record } = found;
	return gameView(timelineOf(season.content, record, season), params.game);
}

const gameView = (timeline: SeriesTimeline | QueryRejection, game: number) =>
	timeline instanceof QueryRejection ? timeline : viewMatch(timeline, { game });

/** `season.seriesSummary` of a series of a closed season, by its record. */
export const closedSeriesSummary = ({ games }: SeriesRecord) =>
	summarizeGames(games);

/**
 * `season.matchView` of a series of a closed season (#1595). `content` is the
 * career's own copy, which every season is played with.
 */
export const closedSeriesMatch = (
	content: SeasonContent,
	record: SeriesRecord,
	{ game }: { readonly game: number },
) => gameView(timelineOf(content, record, content), game);
