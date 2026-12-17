import { type Emitted, QueryRejection } from "../server/dispatcher";
import type { RunningSeason, ScheduleQuery, SeasonSession } from "./handlers";
import { awardPlaces } from "./qualification";
import { bracketRounds, seriesRound } from "./schedule-rounds";
import { isUnusedReservation, localFixtureId } from "./season-stages";
import {
	type StageGraph,
	type StageNode,
	type StageRef,
	sourceRef,
	sourcesOf,
	stageKey,
} from "./stage-model";
import { swissView } from "./swiss-view";

export function projectSchedule(
	season: RunningSeason,
	params: ScheduleQuery = {},
) {
	const slots = season.calendar
		.flatMap(({ ref, series }) => {
			if (
				params.competition !== undefined &&
				ref.competition !== params.competition
			)
				return [];
			const key = stageKey(ref);
			const stage = season.stages.get(key);
			const completed = new Map(
				stage?.played.map((result) => [result.fixture.id, result]),
			);
			const upcoming = new Map(
				stage?.fixtures.map((fixture) => [fixture.id, fixture]),
			);
			const node = season.graph.nodes.get(key);
			const bracket = node?.bracket;
			const rounds = bracket && bracketRounds(bracket);
			const formats = new Map(
				bracket?.matches.map((match) => [match.id, match.bestOf]),
			);
			const play = node?.stage.play;
			// The Bo of a series not paired yet, when its format fixes it.
			const plannedBestOf =
				play?.type === "roundRobin"
					? play.bestOf
					: play?.type === "groups"
						? play.inner.bestOf
						: play?.type === "swiss" && play.bestOf === play.decisiveBestOf
							? play.bestOf
							: undefined;
			// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
			return series.flatMap((slot) => {
				const id = localFixtureId(slot.id);
				if (isUnusedReservation(stage, id)) return [];
				const played = completed.get(id);
				const ready = upcoming.get(id);
				const fixture = played?.fixture ?? ready;
				const bestOf = slot.bestOf ?? formats.get(id) ?? plannedBestOf;
				const round = rounds?.get(id) ?? seriesRound(id);
				return [
					{
						...slot,
						...ref,
						...(bestOf !== undefined && { bestOf }),
						// The series of a bracket, as `competition.bracket` names it.
						...(bracket && { match: id }),
						...(fixture && {
							teams: fixture.teams,
							bestOf: fixture.bestOf,
							priority: fixture.priority,
							tiebreaker: fixture.tiebreaker ?? false,
						}),
						...(round && { round }),
						...(played && {
							winner: played.winner,
							score: [played.result.winsA, played.result.winsB] as const,
						}),
						status: played
							? ("played" as const)
							: ready
								? ("ready" as const)
								: ("pending" as const),
					},
				];
			});
		})
		.sort((a, b) => a.day - b.day);
	// Each series' place in the day of its competition, before the filters.
	const counts = new Map<string, number>();
	const dayOf = (slot: (typeof slots)[number]) =>
		`${slot.competition}/${slot.day}`;
	for (const slot of slots)
		counts.set(dayOf(slot), (counts.get(dayOf(slot)) ?? 0) + 1);
	const seen = new Map<string, number>();
	return slots.flatMap((slot) => {
		const index = (seen.get(dayOf(slot)) ?? 0) + 1;
		seen.set(dayOf(slot), index);
		if (
			slot.day < (params.fromDay ?? 0) ||
			slot.day > (params.toDay ?? Infinity) ||
			(params.team !== undefined && !slot.teams.includes(params.team))
		)
			return [];
		return [{ ...slot, order: { index, count: counts.get(dayOf(slot)) ?? 1 } }];
	});
}

export function recordQualifications(season: RunningSeason, facts: Emitted[]) {
	const qualifications = new Map(season.qualifications);
	for (const [to, places] of season.graph.incoming) {
		for (const { league: from, place } of places) {
			const key = JSON.stringify([to, from, place]);
			if (qualifications.has(key)) continue;
			const awards = awardPlaces(
				season.graph,
				to,
				from,
				place,
				season.outcomes,
			);
			const entry = "places" in awards ? awards.places.get(place) : undefined;
			if (!entry) continue;
			const fact = {
				type: "competition.qualified",
				from,
				to,
				team: entry.team,
				rule: entry.source.rule,
				via: entry.source.via,
			};
			qualifications.set(key, fact);
			facts.push(fact);
		}
	}
	return qualifications;
}

/** The stage a view query names: rejected if unknown, `null` until it starts. */
function stageOf(state: SeasonSession, ref: StageRef) {
	const key = stageKey(ref);
	if (!state.season?.graph.nodes.has(key))
		return new QueryRejection({
			code: "invalid-stage-ref",
			params: { ...ref },
		});
	const stage = state.season.stages.get(key);
	return stage ? { season: state.season, key, stage } : null;
}

export function bracketView(state: SeasonSession, ref: StageRef) {
	const found = stageOf(state, ref);
	if (!found || found instanceof QueryRejection) return found;
	const { season, key, stage } = found;
	const source = season.graph.nodes.get(key)?.bracket;
	const records = new Map(
		[...season.records.values()]
			.filter((r) => r.competition === ref.competition && r.stage === ref.stage)
			.map((r) => [localFixtureId(r.id), r]),
	);
	return stage.bracket && source
		? {
				...stage.bracket,
				...(stage.draw && { draw: stage.draw }),
				matches: stage.bracket.matches.map((match, index) => {
					const record = records.get(match.id);
					const [a, b] = record?.score ?? [0, 0];
					// The stage's bracket is built from `source`, match by match.
					const origin = source.matches[index] as (typeof source.matches)[0];
					return {
						...match,
						// Where each team comes from: a seed, or the winner or loser of a match.
						from: [origin.a, origin.b] as const,
						...(record && {
							series: record.id,
							score:
								record.teams[0] === match.teamA
									? ([a, b] as const)
									: ([b, a] as const),
						}),
					};
				}),
			}
		: null;
}

export function standingsView(state: SeasonSession, ref: StageRef) {
	const found = stageOf(state, ref);
	if (!found || found instanceof QueryRejection) return found;
	const { season, key, stage } = found;
	const swiss = swissView(
		season,
		season.graph.nodes.get(key) as StageNode,
		ref,
		stage,
	);
	return {
		...stage.standings,
		...(stage.groups && { groups: stage.groups }),
		...(swiss && { swiss }),
		destinations: stageDestinations(season.graph, ref),
	};
}

/**
 * Where the places of a stage lead, read from the formats: the later stages
 * that take teams by their place, then the international slots that read the
 * stage. A season-points slot reads no single table and is left out.
 */
function stageDestinations(graph: StageGraph, ref: StageRef) {
	const key = stageKey(ref);
	const stages = [...graph.nodes.values()].flatMap((next) =>
		sourcesOf(next.stage).flatMap((source) =>
			source.kind === "standing" && stageKey(sourceRef(source, next)) === key
				? [
						{
							from: source.from,
							to: source.to,
							...next.ref,
							...(source.group && { group: source.group }),
						},
					]
				: [],
		),
	);
	const events = [...graph.awards].flatMap(([to, leagues]) =>
		(leagues.get(ref.competition) ?? []).flatMap(({ slot, stage }) =>
			slot.rule !== "points" && stage.stage === ref.stage
				? [{ from: 1, to: slot.count, competition: to }]
				: [],
		),
	);
	return [...stages, ...events];
}
