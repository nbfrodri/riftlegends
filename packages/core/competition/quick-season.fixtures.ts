import { competitionSchema } from "@rift-legends/contracts";
import { deriveSeed, idWords } from "../rng/seeds";
import type { Emitted } from "../server/dispatcher";
import type { RunningSeason } from "./handlers";

export type { RunningSeason };

import { resolveStage } from "./season";
import { accepted, client } from "./season.fixtures";
import {
	closeDay,
	openDayLog,
	recordSeries,
	type Slot,
	slotSeries,
} from "./season-play";
import { realSeason } from "./season-replay.fixtures";
import { projectSchedule } from "./season-views";
import { sourcesOf } from "./stage-model";

// A real year without playing its games: each series gets a made-up result
// that depends only on its teams, its id and `results`, never on the season's
// seed, so a season whose seed changes halfway still has the same results.

function quickSeason(body: object): RunningSeason {
	const core = client();
	accepted(core.send("season.create", body));
	const { season } = core.state();
	if (!season) throw new Error("no season");
	return season;
}

type Source = ReturnType<typeof sourcesOf>[number];

const nextDay = (season: RunningSeason) =>
	projectSchedule(season).find(({ status }) => status !== "played")?.day;

function quickSeries(season: RunningSeason, slot: Slot, results: number) {
	const series = slotSeries(season, slot);
	if (!series) throw new Error(`No series for ${slot.id}`);
	const [a, b] = series.fixture.teams;
	const [first, second] = [a, b].sort() as [string, string];
	const winner =
		(deriveSeed(results, 0, ...idWords(first + second + slot.id)) >>> 9) % 2
			? a
			: b;
	const wins = (series.fixture.bestOf + 1) / 2;
	const [winsA, winsB] = winner === a ? [wins, 0] : [0, wins];
	return {
		series,
		played: {
			facts: [],
			winner,
			score: [winsA, winsB] as const,
			result: {
				a,
				b,
				winsA,
				winsB,
				winnerSeconds: wins * 1800,
				groupPoints: series.fixture.groupPoints ?? 1,
			},
		},
	};
}

/** Plays the season's next day; undefined when the year is over. */
export function quickDay(
	season: RunningSeason,
	results = 0,
): { season: RunningSeason; facts: readonly Emitted[] } | undefined {
	const day = nextDay(season);
	if (day === undefined) return undefined;
	const log = openDayLog(season);
	for (const slot of projectSchedule(season)) {
		if (slot.day !== day || slot.status === "played") continue;
		const { series, played } = quickSeries(season, slot, results);
		recordSeries(season.content, log, slot, series, played);
	}
	const closed = closeDay(season, log, day);
	if (!closed.ok) throw new Error(JSON.stringify(closed.error));
	return { season: closed.season, facts: log.facts };
}

/**
 * The season after each day of its year, from its creation: the real one, or
 * another year or other formats of it.
 */
export function quickYear(
	seed: number,
	results = 0,
	other: Partial<
		Pick<ReturnType<typeof realSeason>, "year" | "teams"> & {
			competitions: readonly object[];
		}
	> = {},
): RunningSeason[] {
	const days = [quickSeason({ ...realSeason(seed), ...other })];
	for (let next = quickDay(days[0] as RunningSeason, results); next; ) {
		days.push(next.season);
		next = quickDay(next.season, results);
	}
	return days;
}

/** The year of a league alone, without the events its places lead to. */
export function leagueYear(league: string, results = 0) {
	const { competitions, teams } = realSeason(7);
	const own = competitions.find(({ id }) => id === league);
	return quickYear(7, results, {
		competitions: [{ ...own, slots: [] }],
		teams: teams.filter(({ competition }) => competition === league),
	});
}

/** The year of an international alone: its places go to set teams. */
export function eventYear(event: string) {
	const { competitions, teams } = realSeason(7);
	const { seating: _, ...own } = competitionSchema.parse(
		competitions.find(({ id }) => id === event),
	);
	const placed = (source: Source) => {
		if (source.kind !== "qualified" || !source.places) return source;
		return {
			kind: "fixed",
			...(source.group && { group: source.group }),
			teams: source.places.map(
				({ league, place }) =>
					teams.filter(({ competition }) => competition === league)[place - 1]
						?.id,
			),
		};
	};
	const stages = own.stages.map((stage) => ({
		...stage,
		entrants: sourcesOf(stage).map(placed),
	}));
	return quickYear(7, 0, { competitions: [{ ...own, stages }] });
}

/** The season with the first seed that would draw `stage` otherwise. */
export function otherSeed(season: RunningSeason, stage: string): RunningSeason {
	const { graph, outcomes, year: at } = season;
	const ref = graph.nodes.get(stage)?.ref;
	if (!ref) throw new Error(`No stage ${stage}`);
	const drawnBy = (seed: number) => {
		const resolved = resolveStage(graph, ref, outcomes, seed, at);
		if (resolved.status !== "ready") throw new Error(resolved.status);
		return resolved.entrants.map(({ team }) => team).join();
	};
	const now = drawnBy(season.seed);
	for (let seed = 1; seed < 100; seed++)
		if (drawnBy(seed) !== now) return { ...season, seed };
	throw new Error(`Every seed draws ${stage} alike`);
}
