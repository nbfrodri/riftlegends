import type { Competition } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import cblol from "../content/real/formats/cblol.json";
import firstStand from "../content/real/formats/first-stand.json";
import lck from "../content/real/formats/lck.json";
import lcp from "../content/real/formats/lcp.json";
import lcs from "../content/real/formats/lcs.json";
import lec from "../content/real/formats/lec.json";
import lpl from "../content/real/formats/lpl.json";
import msi from "../content/real/formats/msi.json";
import worlds from "../content/real/formats/worlds.json";
import teams from "../content/real/teams.json";
import { max, min } from "../math/int";
import { buildCalendar, type CalendarStage } from "./calendar";
import { januaryFirst } from "./calendar-windows";
import { seriesRound } from "./schedule-rounds";
import { buildStageGraph } from "./stage-graph";
import { stageKey } from "./stage-model";

// Match days as data (#2246): each stage plays the series its format puts on
// each day of its weeks, matchday by matchday.

const LEAGUES = [lck, lpl, lec, lcp, lcs, cblol];
const EVENTS = [firstStand, msi, worlds];
const roster = teams.map(({ id, league, seed }) => ({
	id,
	competition: league,
	region: league,
	rank: seed,
}));

/** The formats as a career created before #2246 keeps them. */
const withoutMatchDays = (formats: readonly object[]) =>
	(formats as Competition[]).map((format) => ({
		...format,
		stages: format.stages.map((stage) => {
			const { seriesByDay: _, ...window } = stage.window;
			return { ...stage, window };
		}),
	}));

function graphOf(formats: readonly object[], clubs = roster) {
	const built = buildStageGraph(formats, clubs);
	if (!built.ok) throw new Error(JSON.stringify(built.error));
	return built.graph;
}

function plan(
	graph: ReturnType<typeof graphOf>,
	options: Partial<Parameters<typeof buildCalendar>[1]> = {},
) {
	const result = buildCalendar(graph, { year: 2026, seed: 42, ...options });
	if (!result.ok) throw new Error(JSON.stringify(result.error));
	return new Map(result.stages.map((stage) => [stageKey(stage.ref), stage]));
}

const localId = (id: string) => (JSON.parse(id) as string[])[2] ?? "";
const daysOf = ({ series }: CalendarStage) => series.map(({ day }) => day);

/** The first and last day of each matchday of a stage, in their order. */
function matchdaysOf({ series }: CalendarStage) {
	const days = new Map<number, number[]>();
	for (const { id, day } of series) {
		const round = seriesRound(localId(id));
		if (round?.kind !== "matchday") continue;
		const n = round.n ?? 0;
		days.set(n, [...(days.get(n) ?? []), day]);
	}
	return [...days]
		.sort(([a], [b]) => a - b)
		.map(([n, own]) => ({
			n,
			series: own.length,
			first: own.reduce(min),
			last: own.reduce(max),
		}));
}

/** The number of a matchday only grows with the days, without a gap. */
function expectInOrder(stage: CalendarStage) {
	const matchdays = matchdaysOf(stage);
	for (const [index, { n, first }] of matchdays.entries()) {
		expect(n).toBe(index + 1);
		expect(first).toBeGreaterThanOrEqual(matchdays[index - 1]?.last ?? 0);
	}
	return matchdays;
}

const clubs = (count: number) =>
	Array.from({ length: count }, (_, index) => ({
		id: `team-${index}`,
		competition: "league",
		region: "league",
		rank: index + 1,
	}));

function split(
	count: number,
	rounds: number,
	window: object,
	other: object = {},
) {
	return {
		id: "league",
		kind: "league",
		verified: false,
		tiebreak: [],
		stages: [
			{
				id: "split",
				window: { startWeek: 2, weeks: 6, matchDays: 7, ...window },
				entrants: { kind: "fixed", teams: clubs(count).map(({ id }) => id) },
				play: { type: "roundRobin", size: count, rounds, bestOf: 3 },
				...other,
			},
		],
	};
}
const SPLIT = stageKey({ competition: "league", stage: "split" });

describe("a stage with its own match days", () => {
	it("D1 plays each day the series its format says", () => {
		const seriesByDay = [0, 0, 2, 1, 0, 0, 0, 0, 0, 1, 2];
		const format = split(4, 1, { seriesByDay });
		const stage = plan(graphOf([format], clubs(4))).get(SPLIT);
		expect(stage && daysOf(stage)).toEqual([16, 16, 17, 23, 24, 24]);
	});

	it("D2 keeps its weekdays whatever the year", () => {
		const seriesByDay = [0, 0, 2, 2, 0, 0, 0, 0, 0, 2];
		const graph = graphOf([split(4, 1, { seriesByDay })], clubs(4));
		const weekdays = (year: number) =>
			daysOf(plan(graph, { year }).get(SPLIT) as CalendarStage).map(
				(day) => (januaryFirst(year) + day) % 7,
			);
		const saturday = 5;
		for (let year = 2026; year < 2054; year++)
			expect([year, ...weekdays(year)]).toEqual([
				year,
				...[saturday, saturday, 6, 6, saturday, saturday],
			]);
	});

	it("D3 plays a tiebreaker the day after the last series, past its weeks if needed", () => {
		const seriesByDay = [2, 0, 2, 0, 0, 0, 2];
		const graph = graphOf([split(4, 1, { weeks: 1, seriesByDay })], clubs(4));
		const tie = (n: number) => ({
			id: `tie-${n}`,
			teams: ["team-0", "team-1"] as const,
			entrants: ["team-0", "team-1"],
			after: [],
		});
		const stage = plan(graph, {
			extraFixtures: new Map([[SPLIT, [tie(0), tie(1)]]]),
			playedDays: new Map(
				(plan(graph).get(SPLIT) as CalendarStage).series.map(({ id, day }) => [
					id,
					day,
				]),
			),
			fromDay: 21,
		}).get(SPLIT);
		expect(stage && daysOf(stage)).toEqual([14, 14, 16, 16, 20, 20, 21, 22]);
	});

	it("D4 numbers its matchdays by day, with one or two laps and with a team resting", () =>
		fc.assert(
			fc.property(
				fc.integer({ min: 3, max: 11 }),
				fc.constantFrom(1, 2),
				fc.array(fc.integer({ min: 0, max: 4 }), {
					minLength: 1,
					maxLength: 42,
				}),
				(count, rounds, pattern) => {
					fc.pre(pattern.some((series) => series > 0));
					const format = split(count, rounds, {
						weeks: 40,
						seriesByDay: pattern,
					});
					const stage = plan(graphOf([format], clubs(count))).get(
						SPLIT,
					) as CalendarStage;
					const matchdays = expectInOrder(stage);
					expect(matchdays).toHaveLength(
						rounds * (count % 2 ? count : count - 1),
					);
					for (const { series } of matchdays)
						expect(series).toBe((count - (count % 2)) / 2);
					const busy = stage.series.flatMap(({ teams: pair, day }) =>
						pair.map((team) => `${team} on ${day}`),
					);
					expect(new Set(busy).size).toBe(busy.length);
				},
			),
			{ numRuns: 60 },
		));

	it("D5 the days left free by the teams of two matchdays are few", () => {
		// LEC Versus: matchdays of five series on days of up to four.
		const versus = plan(graphOf([...LEAGUES, ...EVENTS])).get(
			stageKey({ competition: "LEC", stage: "versus" }),
		) as CalendarStage;
		expect(daysOf(versus).at(-1)).toBe(39); // The real one ended on day 38.
	});
});

describe("the real leagues", () => {
	const graph = graphOf([...LEAGUES, ...EVENTS]);

	it("M1 every matchday is one round and its number grows with the days", () => {
		const numbered = [...plan(graph)].filter(
			([, stage]) => matchdaysOf(stage).length,
		);
		expect(numbered.length).toBeGreaterThan(15);
		for (const [key, stage] of numbered) {
			const matchdays = expectInOrder(stage);
			const sizes = new Set(matchdays.map(({ series }) => series));
			expect([key, sizes.size]).toEqual([key, 1]);
		}
	});

	it("M2 parallel stages share their days before their teams are known", () => {
		const stages = plan(graph);
		const days = (stage: string) =>
			daysOf(stages.get(stageKey({ competition: "LPL", stage })) as never);
		expect(days("split-2-low")[0]).toBe(99);
		expect(days("split-2-playin-1")).toEqual([142]);
		expect(days("split-2-playin-2")).toEqual([142]);
	});

	it("M3 a career from before keeps its calendar", () => {
		const old = plan(graphOf([...withoutMatchDays(LEAGUES), ...EVENTS]));
		const ends = (competition: string, stage: string) => {
			const days = daysOf(old.get(stageKey({ competition, stage })) as never);
			return [days[0], days.at(-1)];
		};
		expect(ends("LEC", "spring")).toEqual([84, 95]);
		expect(ends("LCK", "rounds-1-2")).toEqual([84, 106]);
		expect(ends("LPL", "split-2-low")).toEqual([105, 109]);
	});

	it("M4 the internationals keep their days", () => {
		const now = plan(graph);
		const old = plan(graphOf([...withoutMatchDays(LEAGUES), ...EVENTS]));
		for (const [key, stage] of now)
			if (EVENTS.some(({ id }) => id === stage.ref.competition))
				expect(daysOf(stage)).toEqual(daysOf(old.get(key) as CalendarStage));
	});
});
