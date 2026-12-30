import { stageDays } from "../competition/calendar-windows";
import { enteringPlaces, eventPlaces } from "../competition/region-seats";
import type { StageProgress } from "../competition/season-stages";
import {
	type StageNode,
	sourcesOf,
	stageKey,
} from "../competition/stage-model";
import { min } from "../math/int";
import type { Season } from "./market-calendar";

// Which clubs are in an international and from when to when (plan 17, W3;
// #1617), from the results of the season: they trade in nothing meanwhile.

/** Whether a team of an unfinished `stage` still plays in it or goes on. */
function staysIn({ stage }: StageNode, progress: StageProgress, team: string) {
	const series = progress.played.filter(({ fixture }) =>
		fixture.teams.includes(team),
	);
	const { play } = stage;
	if (play.type === "swiss")
		return series.filter(({ winner }) => winner !== team).length < play.losses;
	if (!progress.bracket) return true;
	const awaits = progress.bracket.matches.some(
		({ status, teamA, teamB }) =>
			(status === "ready" || status === "waiting") &&
			(teamA === team || teamB === team),
	);
	// Out of the bracket after a win, it goes on to the next stage.
	return awaits || series.at(-1)?.winner === team;
}

/** Whether `team` is out of the competition of `nodes`, its stages in order. */
function isOut(
	season: Season,
	nodes: readonly StageNode[],
	team: string,
): boolean {
	const progressOf = ({ ref }: StageNode) => season.stages.get(stageKey(ref));
	const own = nodes
		.filter((node) =>
			progressOf(node)?.standings.rows.some((row) => row.team === team),
		)
		.at(-1);
	const progress = own && progressOf(own);
	// Qualified for a stage that has not drawn its teams yet.
	if (!own || !progress) return nodes.every((node) => progressOf(node));
	if (!progress.done) return !staysIn(own, progress, team);
	const awaitsNext = nodes
		.slice(nodes.indexOf(own) + 1)
		.some((node) => !progressOf(node));
	return !awaitsNext || !staysIn(own, progress, team);
}

/**
 * The first day of the stage that takes `place` of `league`: the first of the
 * event while a result still decides who takes each one.
 */
function entryDay(
	season: Season,
	nodes: readonly StageNode[],
	league: string,
	place: number,
) {
	const entry = nodes.find((node) =>
		sourcesOf(node.stage).some((source) => {
			if (source.kind !== "qualified" && source.kind !== "pots") return false;
			const taken = enteringPlaces(season.graph, node, source, season.outcomes);
			return (
				"pending" in taken ||
				taken.places.some((own) => own.league === league && own.place === place)
			);
		}),
	);
	return entry && stageDays(entry.stage.window, season.year).startDay;
}

/** The days `team` plays in `nodes`, as far as the season knows them. */
function firstKnownDay(
	season: Season,
	nodes: readonly StageNode[],
	team: string,
) {
	const days = nodes.flatMap(({ ref }) => {
		const progress = season.stages.get(stageKey(ref));
		const entry = season.calendar.find(
			(stage) => stageKey(stage.ref) === stageKey(ref),
		);
		const own = new Set(
			[
				...(progress?.played.map(({ fixture }) => fixture) ?? []),
				...(progress?.fixtures ?? []),
			]
				.filter(({ teams }) => teams.includes(team))
				.map(({ id }) => JSON.stringify([ref.competition, ref.stage, id])),
		);
		return (
			entry?.series.filter(({ id }) => own.has(id)).map((s) => s.day) ?? []
		);
	});
	return days.length ? days.reduce(min) : undefined;
}

type Internationals = ReturnType<typeof readInternationals>;
const knownInternationals = new WeakMap<
	Season["stages"],
	{ readonly of: Season; readonly events: Internationals }
>();

/**
 * The teams qualified for the internationals of the season (W3), read once
 * while its results stay the same: each offer of a round asks for them.
 */
export function internationalsOf(season: Season): Internationals {
	const last = knownInternationals.get(season.stages);
	if (
		last &&
		last.of.year === season.year &&
		last.of.formats === season.formats &&
		last.of.graph === season.graph &&
		last.of.outcomes === season.outcomes &&
		last.of.calendar === season.calendar &&
		last.of.qualifications === season.qualifications
	)
		return last.events;
	const events = readInternationals(season);
	knownInternationals.set(season.stages, { of: season, events });
	return events;
}

function readInternationals(season: Season) {
	return season.formats
		.filter(({ kind }) => kind === "international")
		.flatMap(({ id: competition }) => {
			const nodes = [...season.graph.nodes.values()].filter(
				({ ref }) => ref.competition === competition,
			);
			const { places } = eventPlaces(
				season.graph,
				competition,
				season.outcomes,
			);
			return places.flatMap(({ league, place }) => {
				const key = JSON.stringify([competition, league, place]);
				const team = season.qualifications.get(key)?.team;
				if (typeof team !== "string") return [];
				const firstSeriesDay =
					firstKnownDay(season, nodes, team) ??
					entryDay(season, nodes, league, place);
				return firstSeriesDay === undefined
					? []
					: [
							{
								competition,
								team,
								firstSeriesDay,
								eliminated: isOut(season, nodes, team),
							},
						];
			});
		});
}
