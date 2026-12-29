import { MAX_SERIES_PER_DAY } from "@rift-legends/contracts";
import { max, min } from "../math/int";
import { awardPlaces, type StageOutcomes } from "./qualification";
import { enteringPlaces } from "./region-seats";
import {
	type StageGraph,
	type StageNode,
	sourceRef,
	sourcesOf,
	stageKey,
} from "./stage-model";

export const DAYS_PER_WEEK = 7;
export const DAILY_CAPACITY = MAX_SERIES_PER_DAY;

export interface Window {
	readonly startDay: number;
	readonly endDay: number;
}

export interface StageWindow extends Window {
	readonly node: StageNode;
	readonly after: ReadonlySet<string>;
	readonly matchDays: number;
	readonly maxSeriesPerDay: number;
	readonly possibleTeams: ReadonlySet<string>;
	readonly separateQualifiers: boolean;
}

export const daysInYear = (year: number) =>
	year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 366 : 365;

/** Day zero is January 1. The end of the last week is exclusive. */
export function stageDays(
	{ startWeek, weeks }: StageNode["stage"]["window"],
	year: number,
): Window {
	return {
		startDay: min(startWeek * DAYS_PER_WEEK, daysInYear(year)),
		endDay: min((startWeek + weeks) * DAYS_PER_WEEK, daysInYear(year)),
	};
}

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
		const { matchDays, maxSeriesPerDay } = node.stage.window;
		return {
			key,
			node,
			after,
			matchDays,
			maxSeriesPerDay,
			...stageDays(node.stage.window, year),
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
