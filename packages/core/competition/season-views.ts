import { type Emitted, QueryRejection } from "../server/dispatcher";
import type { RunningSeason, ScheduleQuery, SeasonSession } from "./handlers";
import { awardPlaces } from "./qualification";
import { eventPlaces, leagueRules } from "./region-seats";
import { projectEntry, type Reservation } from "./schedule-entry";
import { isUnusedReservation, localFixtureId } from "./season-stages";
import {
	type StageNode,
	type StageRef,
	sourceRef,
	sourcesOf,
	stageKey,
} from "./stage-model";
import { swissView } from "./swiss-view";

type RawSlot = NonNullable<ReturnType<ReturnType<typeof projectEntry>>>;
type ScheduleSlot = ReturnType<typeof projectSchedule>[number];

const DEFAULT_FROM_DAY = 0;

/** Stable day sorting preserves calendar order within each competition/day. */
function withOrder(
	season: RunningSeason,
	slot: RawSlot,
	source: Reservation,
): ScheduleSlot {
	let index = 0;
	let count = 0;
	for (const { ref, series } of season.calendar) {
		if (ref.competition !== slot.competition) continue;
		const stage = season.stages.get(stageKey(ref));
		for (const reservation of series) {
			if (reservation.day !== slot.day) continue;
			if (isUnusedReservation(stage, localFixtureId(reservation.id))) continue;
			count++;
			if (reservation === source) index = count;
		}
	}
	return { ...slot, order: { index, count } };
}

/** Select the earliest match, retaining the first reservation on a tie. */
function findSlot(
	season: RunningSeason,
	acceptSource: (source: Reservation) => boolean,
	acceptSlot: (slot: RawSlot) => boolean,
): ScheduleSlot | undefined {
	let best: { slot: RawSlot; source: Reservation } | undefined;
	for (const entry of season.calendar) {
		let project: ReturnType<typeof projectEntry> | undefined;
		for (const source of entry.series) {
			if (
				source.day < DEFAULT_FROM_DAY ||
				source.day >= (best?.slot.day ?? Infinity) ||
				!acceptSource(source)
			)
				continue;
			project ??= projectEntry(season, entry);
			const slot = project(source);
			if (slot && acceptSlot(slot)) best = { slot, source };
		}
	}
	return best && withOrder(season, best.slot, best.source);
}

export function slotById(
	season: RunningSeason,
	id: string,
): ScheduleSlot | undefined {
	return findSlot(
		season,
		(source) => source.id === id,
		() => true,
	);
}

export function nextSlot(
	season: RunningSeason,
	team?: string,
): ScheduleSlot | undefined {
	return findSlot(
		season,
		() => true,
		(slot) =>
			slot.status !== "played" &&
			(team === undefined || slot.teams.includes(team)),
	);
}

export function projectSchedule(
	season: RunningSeason,
	params: ScheduleQuery = {},
) {
	const slots = season.calendar
		.flatMap((entry) => {
			if (
				params.competition !== undefined &&
				entry.ref.competition !== params.competition
			)
				return [];
			const project = projectEntry(season, entry);
			return entry.series.flatMap((source) => {
				const slot = project(source);
				return slot ? [slot] : [];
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
			slot.day < (params.fromDay ?? DEFAULT_FROM_DAY) ||
			slot.day > (params.toDay ?? Infinity) ||
			(params.team !== undefined && !slot.teams.includes(params.team))
		)
			return [];
		return [{ ...slot, order: { index, count: counts.get(dayOf(slot)) ?? 1 } }];
	});
}

export function recordQualifications(season: RunningSeason, facts: Emitted[]) {
	const qualifications = new Map(season.qualifications);
	for (const to of season.graph.incoming.keys()) {
		const { places } = eventPlaces(season.graph, to, season.outcomes);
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
		destinations: stageDestinations(season, ref),
	};
}

/**
 * Where the places of a stage lead, read from the formats: the later stages
 * that take teams by their place, then the international slots that read the
 * stage. A season-points slot reads no single table and is left out.
 */
function stageDestinations(
	{ graph, outcomes }: Pick<RunningSeason, "graph" | "outcomes">,
	ref: StageRef,
) {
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
	const events = [...graph.awards.keys()].flatMap((to) =>
		leagueRules(graph, to, ref.competition, outcomes).flatMap(
			({ slot, stage }) =>
				slot.rule !== "points" && stage.stage === ref.stage
					? [{ from: 1, to: slot.count, competition: to }]
					: [],
		),
	);
	return [...stages, ...events];
}
