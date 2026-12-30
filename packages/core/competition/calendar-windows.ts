import { MAX_SERIES_PER_DAY } from "@rift-legends/contracts";
import { idiv, max, min } from "../math/int";
import { awardPlaces, type StageOutcomes } from "./qualification";
import { enteringPlaces } from "./region-seats";
import {
	type StageGraph,
	type StageNode,
	type StageRef,
	sourceRef,
	sourcesOf,
	stageKey,
} from "./stage-model";

export const DAYS_PER_WEEK = 7;
export const DAILY_CAPACITY = MAX_SERIES_PER_DAY;

/**
 * Days a stage with its own match days can run past its weeks, so its
 * tiebreakers always fit: they start the day after its last series.
 */
const SPARE_DAYS = 14;

export interface Window {
	readonly startDay: number;
	readonly endDay: number;
}

export interface StageWindow extends Window {
	readonly node: StageNode;
	readonly after: ReadonlySet<string>;
	readonly matchDays: number;
	readonly maxSeriesPerDay: number;
	/** The series planned from `startDay` on, if the format has its match days. */
	readonly seriesByDay: readonly number[] | undefined;
	readonly possibleTeams: ReadonlySet<string>;
	readonly separateQualifiers: boolean;
}

export const daysInYear = (year: number) =>
	year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 366 : 365;

type StageWeeks = StageNode["stage"]["window"];

/** The weekday of January 1, with Monday as 0. */
export function januaryFirst(year: number): number {
	// Each completed year shifts it by one weekday, plus another for each leap year.
	const previous = year - 1;
	const leaps = idiv(previous, 4) - idiv(previous, 100) + idiv(previous, 400);
	return (previous + leaps) % DAYS_PER_WEEK;
}

/** From January 1 to the nearest Thursday, the day the weeks of 2026 start. */
const toThursday = (year: number) => 3 - januaryFirst(year);

const matchDaysFrom = ({ seriesByDay }: StageWeeks) =>
	seriesByDay?.findIndex((series) => series > 0) ?? 0;

/**
 * Day zero is January 1. The end of the last week is exclusive. A stage with
 * its own match days starts on the first of them and keeps their weekdays
 * whatever the year.
 */
export function stageDays(window: StageWeeks, year: number): Window {
	const { startWeek, weeks, seriesByDay } = window;
	const weekStart = seriesByDay ? toThursday(year) : 0;
	const startDay =
		startWeek * DAYS_PER_WEEK + weekStart + matchDaysFrom(window);
	const endDay = (startWeek + weeks) * DAYS_PER_WEEK + weekStart;
	return {
		startDay: min(startDay, daysInYear(year)),
		endDay: min(endDay, daysInYear(year)),
	};
}

/** The day of the last series of each stage of a competition. */
export type LastDays = ReadonlyMap<string, number>;

export const lastDays = (
	calendar: readonly {
		readonly ref: StageRef;
		readonly series: readonly { readonly day: number }[];
	}[],
	competition: string | undefined,
): LastDays =>
	new Map(
		calendar
			.filter(({ ref }) => ref.competition === competition)
			.map(({ ref, series }) => [ref.stage, series.at(-1)?.day ?? -1]),
	);

/** The day after a stage: its last series can go past its weeks (tiebreakers). */
export const stageEnd = (
	{ id, window }: Pick<StageNode["stage"], "id" | "window">,
	year: number,
	last?: LastDays,
) => max(stageDays(window, year).endDay, (last?.get(id) ?? -1) + 1);

interface StageBlock {
	group: string | undefined;
	previous: string[];
	current: string[];
}

export function stageOrder(graph: StageGraph) {
	const order: { key: string; node: StageNode; after: ReadonlySet<string> }[] =
		[];
	const blocks = new Map<string, StageBlock>();
	for (const [key, node] of graph.nodes) {
		const { competition } = node.ref;
		const after = new Set(graph.dependencies.get(key));
		if (graph.leagues.has(competition)) {
			const group = node.stage.parallelGroup;
			const block = blocks.get(competition);
			const next: StageBlock =
				group !== undefined && block?.group === group
					? block
					: { group, previous: block?.current ?? [], current: [] };
			for (const previous of next.previous) after.add(previous);
			next.current.push(key);
			blocks.set(competition, next);
		}
		order.push({ key, node, after });
	}
	return order;
}

const teamsOf = (graph: StageGraph, league: string) =>
	[...graph.teams.values()]
		.filter(({ competition }) => competition === league)
		.map(({ id }) => id);

/** The teams that can still take the places of `source`, or that took them. */
function qualifiersOf(
	graph: StageGraph,
	node: StageNode,
	source: Parameters<typeof enteringPlaces>[2],
	outcomes: StageOutcomes,
) {
	const { competition } = node.ref;
	const seats = enteringPlaces(graph, node, source, outcomes);
	// Until the result that gives the seats, any team of any league (W9).
	if ("pending" in seats)
		return [...(graph.awards.get(competition)?.keys() ?? [])].flatMap(
			(league) => teamsOf(graph, league),
		);
	return seats.places.flatMap(({ league, place }) => {
		const awarded = awardPlaces(graph, competition, league, place, outcomes);
		if (!("places" in awarded)) return teamsOf(graph, league);
		const entry = awarded.places.get(place);
		return entry ? [entry.team] : [];
	});
}

/** The teams that can still play a stage, once its feeders have a window. */
function possibleTeamsOf(
	graph: StageGraph,
	node: StageNode,
	windows: ReadonlyMap<string, StageWindow>,
	outcomes: StageOutcomes,
): ReadonlySet<string> {
	return new Set(
		sourcesOf(node.stage).flatMap((source) => {
			if (source.kind === "fixed") return source.teams;
			if (source.kind === "standing" || source.kind === "bracket") {
				const origin = windows.get(stageKey(sourceRef(source, node)));
				return [...(origin?.possibleTeams ?? [])];
			}
			return qualifiersOf(graph, node, source, outcomes);
		}),
	);
}

/** From the first to the last day of each event outside the leagues, and who can go. */
function internationalEvents(
	graph: StageGraph,
	windows: ReadonlyMap<string, StageWindow>,
) {
	const events = new Map<string, { window: Window; teams: Set<string> }>();
	for (const { node, startDay, endDay, possibleTeams } of windows.values()) {
		const id = node.ref.competition;
		if (graph.leagues.has(id)) continue;
		const known = events.get(id);
		events.set(id, {
			window: {
				startDay: min(startDay, known?.window.startDay ?? startDay),
				endDay: max(endDay, known?.window.endDay ?? endDay),
			},
			teams: new Set([...(known?.teams ?? []), ...possibleTeams]),
		});
	}
	return events.values();
}

/** Calendar week 0 starts January 1, including for the Leaguepedia windows. */
export function stageWindows(
	graph: StageGraph,
	year: number,
	outcomes: StageOutcomes,
) {
	const configured = stageOrder(graph).map(({ key, node, after }) => {
		const { window } = node.stage;
		const { matchDays, maxSeriesPerDay, seriesByDay } = window;
		const { startDay, endDay } = stageDays(window, year);
		return {
			key,
			node,
			after,
			matchDays,
			maxSeriesPerDay,
			seriesByDay: seriesByDay?.slice(matchDaysFrom(window)),
			startDay,
			endDay: seriesByDay ? min(endDay + SPARE_DAYS, daysInYear(year)) : endDay,
		};
	});
	const pending = configured.sort(
		(a, b) => a.endDay - b.endDay || a.startDay - b.startDay,
	);
	const windows = new Map<string, StageWindow>();
	while (pending.length > 0) {
		const index = pending.findIndex(({ after }) =>
			[...after].every((key) => windows.has(key)),
		);
		if (index === -1) return { cycle: pending[0]?.node };
		const item = pending.splice(index, 1)[0];
		if (!item) break;
		const { node } = item;
		windows.set(item.key, {
			...item,
			possibleTeams: possibleTeamsOf(graph, node, windows, outcomes),
			separateQualifiers: sourcesOf(node.stage).every(
				({ kind }) => kind === "qualified" || kind === "pots",
			),
		});
	}

	const absences = new Map<string, Window[]>();
	for (const { window, teams } of internationalEvents(graph, windows)) {
		for (const team of teams) {
			const current = absences.get(team) ?? [];
			current.push(window);
			absences.set(team, current);
		}
	}
	return { windows, absences, seasonDays: daysInYear(year) };
}
