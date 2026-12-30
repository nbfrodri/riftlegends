import type { CoreError } from "@rift-legends/contracts";
import { ceilDiv, idiv, max, min } from "../math/int";
import {
	allocate,
	type CalendarSeries,
	capacityOf,
	type Job,
} from "./calendar-allocation";
import { type FixtureSlot, stageFixtures } from "./calendar-fixtures";
import {
	DAILY_CAPACITY,
	DAYS_PER_WEEK,
	januaryFirst,
	type StageWindow,
	stageWindows,
} from "./calendar-windows";
import { matchdayOrder } from "./matchday-order";
import type { StageOutcomes } from "./qualification";
import type { StageDraw } from "./stage-draw";
import { type StageGraph, type StageRef, stageError } from "./stage-model";

export interface CalendarStage {
	readonly ref: StageRef;
	readonly startDay: number;
	readonly endDay: number;
	readonly series: readonly CalendarSeries[];
}

interface CalendarOptions {
	readonly year: number;
	readonly seed: number;
	readonly outcomes?: StageOutcomes;
	/** The stages already open: each keeps the draw it announced (#1927). */
	readonly stages?: ReadonlyMap<string, { readonly draw?: StageDraw }>;
	readonly extraFixtures?: ReadonlyMap<string, readonly FixtureSlot[]>;
	readonly skipFixture?: (ref: StageRef, id: string) => boolean;
	readonly playedDays?: ReadonlyMap<string, number>;
	readonly fromDay?: number;
}

type CalendarResult =
	| { ok: true; stages: readonly CalendarStage[] }
	| { ok: false; error: CoreError };

function availableDays(stage: StageWindow): number {
	let available = 0;
	for (let day = stage.startDay; day < stage.endDay; day += DAYS_PER_WEEK) {
		available += min(stage.matchDays, stage.endDay - day);
	}
	return available;
}

function tooLong(
	stage: StageWindow,
	minimum: number,
): { ok: false; error: CoreError } {
	const available = availableDays(stage);
	return {
		ok: false,
		error: stageError(stage.node, "format-too-long", {
			needed: max(available + 1, minimum),
			available,
		}),
	};
}

function minimumDays(stage: StageWindow, fixtures: readonly FixtureSlot[]) {
	const appearances = new Map<string, number>();
	let days = ceilDiv(fixtures.length, stage.maxSeriesPerDay);
	for (const { entrants } of fixtures) {
		for (const team of entrants) {
			const count = (appearances.get(team) ?? 0) + 1;
			appearances.set(team, count);
			days = max(days, count);
		}
	}
	const depth = new Map<string, number>();
	for (const { id, after } of fixtures) {
		const length =
			1 +
			after.reduce(
				(longest, before) => max(longest, depth.get(before) ?? 0),
				0,
			);
		depth.set(id, length);
		days = max(days, length);
	}
	return days;
}

/** The teams a series can keep busy: its own, or any of the stage until known. */
function teamsAt({ teams: [home, away] }: FixtureSlot, stage: StageWindow) {
	return home !== null && away !== null
		? new Set([home, away])
		: stage.possibleTeams;
}

/** The fixtures in the order to place them: by matchday, if it has match days. */
function inOrder(
	stage: StageWindow,
	fixtures: readonly FixtureSlot[],
	year: number,
) {
	if (!stage.seriesByDay || fixtures[0]?.matchday === undefined)
		return fixtures;
	const matchdays: FixtureSlot[][] = [];
	for (const fixture of fixtures) {
		const { matchday = 0 } = fixture;
		matchdays[matchday] = [...(matchdays[matchday] ?? []), fixture];
	}
	return matchdayOrder(
		matchdays,
		(day) => capacityOf(stage, stage.startDay + day),
		// From Monday to Sunday.
		(day) => idiv(stage.startDay + day + januaryFirst(year), DAYS_PER_WEEK),
	);
}

/**
 * A stage whose competition has more series between two dates than it can play.
 * A cheap necessary check before searching.
 */
function crowdedStage(jobs: readonly Job[]): StageWindow | undefined {
	for (const competition of new Set(
		jobs.map(({ stage }) => stage.node.ref.competition),
	)) {
		const own = jobs.filter(
			({ stage }) => stage.node.ref.competition === competition,
		);
		for (const start of new Set(own.map(({ stage }) => stage.startDay))) {
			const relevant = own.filter(({ stage }) => stage.startDay >= start);
			for (const end of new Set(relevant.map(({ stage }) => stage.endDay))) {
				const due = relevant.filter(({ stage }) => stage.endDay <= end);
				if (due.length > (end - start) * DAILY_CAPACITY)
					return due.at(-1)?.stage;
			}
		}
	}
	return undefined;
}

/** What the allocator has to place for a stage, whose jobs start at `first`. */
function jobsOf(
	stage: StageWindow,
	fixtures: readonly FixtureSlot[],
	{
		first,
		previousStages,
		playedDays,
		fromDay,
	}: {
		readonly playedDays: CalendarOptions["playedDays"] | undefined;
		readonly fromDay: number | undefined;
		readonly first: number;
		readonly previousStages: readonly number[];
	},
): Job[] {
	const { competition, stage: id } = stage.node.ref;
	const placeOf = new Map(
		fixtures.map((fixture, index) => [fixture.id, first + index]),
	);
	return fixtures.map((fixture, index) => ({
		fixedDay: playedDays?.get(JSON.stringify([competition, id, fixture.id])),
		fromDay,
		stage,
		fixture,
		after: [
			...previousStages,
			...fixture.after.flatMap((before) => placeOf.get(before) ?? []),
		],
		notBefore:
			stage.seriesByDay && fixture.matchday !== undefined && index > 0
				? first + index - 1
				: undefined,
		teams: teamsAt(fixture, stage),
	}));
}

/** Plan the season within its fixed Gregorian year. Pending series use slots
 * until the stage resolver supplies teams. No clock or random draws are needed
 * for day placement; the seed is only used to resolve the existing stage draw. */
export function buildCalendar(
	graph: StageGraph,
	{
		year,
		seed,
		outcomes = new Map(),
		stages: open,
		extraFixtures,
		skipFixture,
		playedDays,
		fromDay,
	}: CalendarOptions,
): CalendarResult {
	if (!Number.isSafeInteger(year) || year < 1970 || year > 9999)
		return {
			ok: false,
			error: { code: "invalid-format", params: { path: "year" } },
		};
	const planned = stageWindows(graph, year, outcomes);
	if (!planned.windows) {
		return {
			ok: false,
			error: { code: "invalid-stage-ref", params: { ...planned.cycle?.ref } },
		};
	}

	const jobs: Job[] = [];
	const stageJobs = new Map<string, number[]>();
	for (const [key, stage] of planned.windows) {
		const result = stageFixtures(
			graph,
			stage.node,
			outcomes,
			seed,
			year,
			open?.get(key)?.draw,
		);
		if (result.error) return { ok: false, error: result.error };
		const fixtures = [
			...inOrder(stage, result.fixtures, year),
			...(extraFixtures?.get(key) ?? []),
		].filter(({ id }) => !skipFixture?.(stage.node.ref, id));
		const minimum = minimumDays(stage, fixtures);
		if (minimum > availableDays(stage)) return tooLong(stage, minimum);

		const own = jobsOf(stage, fixtures, {
			first: jobs.length,
			previousStages: [...stage.after].flatMap((id) => stageJobs.get(id) ?? []),
			playedDays,
			fromDay,
		});
		stageJobs.set(
			key,
			own.map((_, index) => jobs.length + index),
		);
		jobs.push(...own);
	}

	const crowded = crowdedStage(jobs);
	if (crowded) return tooLong(crowded, 0);

	const result = allocate(
		jobs,
		planned.seasonDays,
		planned.absences,
		graph.leagues,
	);
	if (!Array.isArray(result)) return tooLong(result.stage, 0);
	const stages: CalendarStage[] = [];
	for (const [key, { ref }] of graph.nodes) {
		const stage = planned.windows.get(key) as StageWindow;
		stages.push({
			ref,
			startDay: stage.startDay,
			endDay: stage.endDay,
			series: (stageJobs.get(key) ?? [])
				.map((index) => result[index] as CalendarSeries)
				.sort((a, b) => a.day - b.day),
		});
	}
	return { ok: true, stages };
}
