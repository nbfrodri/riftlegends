import type { SeriesStage } from "../match/mental";
import { SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import type { Emitted } from "../server/dispatcher";
import { SIM_VERSION } from "../version";
import { buildCalendar } from "./calendar";
import { afterSeries } from "./chemistry";
import type { RunningSeason, SeasonContent } from "./handlers";
import { chemistryCut, playerChanges } from "./player-changes";
import { gamesOf } from "./recorded-games";
import type {
	PlayVersions,
	SeriesRecord,
	SeriesTimeline,
} from "./season-records";
import type { Fearless, SeasonFixture } from "./season-series";
import {
	isUnusedReservation,
	localFixtureId,
	type StageProgress,
} from "./season-stages";
import type { Played } from "./season-tables";
import { updateStages } from "./season-update";
import type { projectSchedule } from "./season-views";
import { seriesStage } from "./series-stage";
import { stageKey } from "./stage-model";

export type Slot = ReturnType<typeof projectSchedule>[number];

/** What a slot of the calendar plays: its fixture and the seed of its series. */
export interface SlotSeries {
	readonly key: string;
	readonly fixture: StageProgress["fixtures"][number];
	readonly seed: number;
	readonly fearless: Fearless;
	/** The stage its mental layer plays under (#760). */
	readonly seriesStage: SeriesStage;
}

export function slotSeries(
	season: RunningSeason,
	slot: Slot,
): SlotSeries | undefined {
	const key = stageKey(slot);
	const node = season.graph.nodes.get(key);
	const stored = season.stages
		.get(key)
		?.fixtures.find(({ id }) => id === localFixtureId(slot.id));
	if (!node || !stored) return undefined;
	// Series seeds are isolated from draws of priority and from the calendar day.
	const fixtureIndex = node.bracket
		? node.bracket.matches.findIndex(({ id }) => id === stored.id)
		: Number(stored.id.split("-").at(-1));
	// The better seed has a bracket's game-1 priority (#1297), also for a
	// fixture a save from before #1297 stored without `priorityBy`.
	const fixture =
		node.bracket && fixtureIndex >= 0
			? { ...stored, priorityBy: "seed" as const }
			: stored;
	const seed = deriveSeed(
		season.seed,
		SCOPES.competition,
		node.competitionIndex,
		season.year,
		node.stageIndex,
		0xfffffffb,
		fixture.round,
		fixtureIndex,
	);
	const format = season.formats[node.competitionIndex];
	const fearless = format?.fearless ?? "hard";
	const stage = seriesStage(format?.kind ?? "league", node.bracket, fixture.id);
	return { key, fixture, seed, fearless, seriesStage: stage };
}

/** The series a day has already played, and the facts and results it gave. */
export interface DayLog {
	readonly playedDays: Map<string, number>;
	readonly records: Map<string, SeriesRecord>;
	readonly today: Map<string, Played[]>;
	readonly facts: Emitted[];
	/** The versions its series are played with. */
	readonly versions: PlayVersions;
}

const versionsOf = (season: RunningSeason): PlayVersions => ({
	sim: SIM_VERSION,
	content: season.content.version,
});

export const openDayLog = (season: RunningSeason): DayLog => ({
	versions: versionsOf(season),
	playedDays: new Map(season.playedDays),
	records: new Map(season.records),
	today: new Map(),
	facts: [],
});

/**
 * A copy of the log of a day already started, for its next batch. The
 * session's log stays as it was saved, so a batch whose save fails is played
 * again (#1828); its series play with the app's versions, which a career
 * opened by a newer app has changed since the earlier batches.
 */
export const continueDayLog = (season: RunningSeason, log: DayLog): DayLog => ({
	versions: versionsOf(season),
	playedDays: new Map(log.playedDays),
	records: new Map(log.records),
	today: new Map([...log.today].map(([key, results]) => [key, [...results]])),
	facts: [...log.facts],
});

interface PlayedSeries {
	readonly facts: readonly Emitted[];
	readonly score: readonly [number, number];
	readonly winner: string;
	readonly result: Played["result"];
	/** The user's series' timeline; AI series are replayed instead. */
	readonly timeline?: SeriesTimeline;
}

/** Writes a finished series in the log: the same facts whoever played it. */
export function recordSeries(
	content: SeasonContent,
	log: DayLog,
	slot: Slot,
	{ key, fixture, seed, fearless, seriesStage }: SlotSeries,
	played: PlayedSeries,
) {
	const { competition, stage, day } = slot;
	log.facts.push(...played.facts, {
		type: "competition.seriesRecorded",
		competition,
		stage,
		day,
		round: fixture.round,
		teams: fixture.teams,
		score: played.score,
		winner: played.winner,
		tiebreaker: fixture.tiebreaker ?? false,
	});
	const games = gamesOf(played.facts);
	const cut = chemistryCut(content, fixture.teams);
	const starters = playerChanges(
		content,
		new Set(games[0]?.lines.map(({ player }) => player)),
	);
	log.records.set(slot.id, {
		id: slot.id,
		competition,
		stage,
		day,
		teams: fixture.teams,
		score: played.score as SeriesRecord["score"],
		winner: played.winner,
		fixture: fixture as SeasonFixture,
		seed,
		fearless,
		seriesStage,
		versions: log.versions,
		games,
		...(cut.pairValues && {
			pairValues: played.timeline ? [] : cut.pairValues,
		}),
		// A series with its timeline is never played again.
		...(played.timeline
			? { timeline: played.timeline }
			: {
					...(starters.length && { starters }),
					...(cut.lineupChemistry && {
						lineupChemistry: true,
					}),
				}),
	});
	const results = log.today.get(key) ?? [];
	results.push({ fixture, winner: played.winner, result: played.result });
	log.today.set(key, results);
	log.playedDays.set(slot.id, day);
}

/** Advances the stages with what the log holds and makes room for new tiebreakers. */
export function closeDay(season: RunningSeason, log: DayLog, day: number) {
	const { playedDays, records, today, facts } = log;
	const content =
		season.content.pairs && records.size > season.records.size
			? afterSeries(
					season.content,
					[...records.values()].slice(season.records.size),
				)
			: season.content;
	const updated = updateStages(
		{ ...season, content, playedDays, records },
		today,
		facts,
	);
	if (!updated.ok) return updated;
	let next = updated.season;
	const extraFixtures = new Map(
		[...next.stages]
			.filter(([, stage]) => stage.ties.length)
			.map(([key, stage]) => [key, stage.ties]),
	);
	if (
		[...extraFixtures].some(
			([key, ties]) => ties.length > (season.stages.get(key)?.ties.length ?? 0),
		)
	) {
		// Keep history fixed while making room for the newly discovered tiebreakers.
		const calendar = buildCalendar(season.graph, {
			year: season.year,
			seed: season.seed,
			outcomes: next.outcomes,
			stages: next.stages,
			extraFixtures,
			skipFixture: (ref, id) =>
				isUnusedReservation(next.stages.get(stageKey(ref)), id),
			playedDays,
			fromDay: day + 1,
		});
		if (!calendar.ok) return calendar;
		next = { ...next, calendar: calendar.stages };
	}
	return { ok: true as const, season: next };
}
