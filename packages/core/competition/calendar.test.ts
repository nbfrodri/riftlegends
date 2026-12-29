import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import firstStand from "../content/real/formats/first-stand.json";
import msi from "../content/real/formats/msi.json";
import worlds from "../content/real/formats/worlds.json";
import internationals from "../content/real/internationals.json";
import { buildCalendar } from "../index";
import { abs } from "../math/int";
import { stageWindows } from "./calendar-windows";
import type { StageOutcomes } from "./qualification";
import { type Fixture, roundRobin } from "./round-robin";
import { buildStageGraph } from "./stage-graph";
import { type SeasonTeam, type Stage, stageKey } from "./stage-model";
import { computeStandings } from "./standings";

const window = { startWeek: 0, weeks: 2, matchDays: 7, maxSeriesPerDay: 4 };
const options = { year: 2026, seed: 42 };

const roster = (size: number, competition = "league"): SeasonTeam[] =>
	Array.from({ length: size }, (_, index) => ({
		id: `${competition}-${index + 1}`,
		competition,
		region: competition,
		rank: index + 1,
	}));

function leagueStage(
	teams: readonly SeasonTeam[],
	settings: Partial<Stage["window"]> = {},
	rounds: 1 | 2 = 1,
	id = "split",
): Stage {
	return {
		id,
		window: { ...window, ...settings },
		entrants: { kind: "fixed", teams: teams.map(({ id }) => id) },
		play: { type: "roundRobin", size: teams.length, rounds, bestOf: 3 },
	};
}

const league = (id: string, stages: Stage[]) => ({
	id,
	kind: "league",
	verified: false,
	tiebreak: [],
	stages,
});

function graph(formats: readonly unknown[], teams: readonly SeasonTeam[]) {
	const built = buildStageGraph(formats, teams);
	if (!built.ok) throw new Error(JSON.stringify(built.error));
	return built.graph;
}

function scheduled(result: ReturnType<typeof buildCalendar>) {
	if (!result.ok) throw new Error(JSON.stringify(result.error));
	return result.stages;
}

function pairKey({ a, b }: Fixture): string {
	return JSON.stringify([a, b].sort());
}

describe("season calendar", () => {
	it("C1 schedules league fixtures on integer days and explains a delayed series", () => {
		const teams = roster(4);
		const [stage] = scheduled(
			buildCalendar(
				graph([league("league", [leagueStage(teams)])], teams),
				options,
			),
		);

		expect(stage).toMatchObject({ startDay: 0, endDay: 14 });
		expect(stage?.series.map(({ day }) => day)).toEqual([0, 0, 1, 1, 2, 2]);
		expect(stage?.series[2]?.explanation).toMatchObject({
			rule: "first-available",
			earliestDay: 0,
			skipped: [{ day: 0, reason: "team-busy" }],
		});
	});

	it("C2 reserves the whole international window for qualified teams and orders league stages", () => {
		const teams = roster(4);
		const first = leagueStage(teams, { weeks: 1 }, 1, "qualifier");
		const next = leagueStage(teams, { startWeek: 1 }, 1, "next");
		const domestic = {
			...league("league", [first, next]),
			slots: [
				{
					to: "cup",
					rule: "standing",
					count: 2,
					stage: first.id,
					cascade: "next",
				},
			],
		};
		const cup = {
			id: "cup",
			kind: "international",
			verified: false,
			tiebreak: [],
			stages: [
				{
					...leagueStage(teams.slice(0, 2), {
						startWeek: 1,
						weeks: 1,
						matchDays: 1,
					}),
					entrants: { kind: "qualified", competition: "cup" },
				},
			],
		};
		const outcomes: StageOutcomes = new Map([
			[
				stageKey({ competition: "league", stage: first.id }),
				{
					standings: {
						pending: [],
						rows: teams.map(({ id, rank }) => ({
							team: id,
							rank,
							seriesWins: 0,
							seriesLosses: 0,
							gameWins: 0,
							gameLosses: 0,
							explanation: { criterion: "none", tied: [], values: {} },
						})),
					},
				},
			],
		]);

		const stages = scheduled(
			buildCalendar(graph([domestic, cup], teams), { ...options, outcomes }),
		);
		const qualifier = stages.find(({ ref }) => ref.stage === "qualifier");
		const international = stages.find(({ ref }) => ref.competition === "cup");
		const leagueSeries = stages.find(({ ref }) => ref.stage === "next")?.series;
		expect(qualifier?.series.at(-1)?.day).toBeLessThan(7);
		expect(international?.series[0]).toMatchObject({
			day: 7,
			teams: ["league-1", "league-2"],
		});
		expect(leagueSeries?.filter(({ day }) => day < 14)).toEqual([
			expect.objectContaining({ day: 7, teams: ["league-3", "league-4"] }),
		]);
		expect(leagueSeries?.filter(({ day }) => day >= 14)).toHaveLength(5);
	});

	it("C2 waits for a previous league stage even when both windows open together", () => {
		const teams = roster(2);
		const [first, second] = scheduled(
			buildCalendar(
				graph(
					[
						league("league", [
							leagueStage(teams),
							leagueStage(teams, {}, 1, "next"),
						]),
					],
					teams,
				),
				options,
			),
		);
		expect(first?.series[0]?.day).toBe(0);
		expect(second?.series[0]?.day).toBe(1);
	});

	it.each([
		[firstStand, [2, 2, 1, 1, 1, 1], "2026-03-16", [74, 74, 79]],
		[msi, [2, 2, 2, 2, 2, 1], "2026-06-28", [178, 183]],
		[worlds, [4, 4, 3, 3, 3, 2], "2026-10-15", [287, 295, 306]],
	] as const)(
		"C3 starts the 2026 $id within a week of each real stage",
		(format, slots, firstDate, realStarts) => {
			const leagues = ["LCK", "LPL", "LEC", "LCP", "LCS", "CBLOL"];
			const teams = leagues.flatMap((id) => roster(4, id));
			const domestic = leagues.map((id, index) => ({
				...league(id, [
					leagueStage(teams.filter((team) => team.competition === id)),
				]),
				slots: [
					{
						to: format.id,
						rule: "standing",
						stage: "split",
						count: slots[index],
						cascade: "next",
					},
				],
			}));
			// With fixed places: these leagues have no MSI for Worlds to follow.
			const fixed = { ...format, seating: undefined };
			const event = internationals.events.find(({ id }) => id === format.id);
			expect(event?.matches[0]?.date).toBe(firstDate);

			const stages = scheduled(
				buildCalendar(graph([...domestic, fixed], teams), options),
			).filter(({ ref }) => ref.competition === format.id);
			expect(stages).toHaveLength(realStarts.length);
			for (const [index, stage] of stages.entries()) {
				expect(stage.series.length).toBeGreaterThan(0);
				expect(
					abs((stage.series[0]?.day as number) - (realStarts[index] as number)),
				).toBeLessThanOrEqual(7);
			}
		},
	);

	it("C4 packs four series from separate leagues onto the only match day", () => {
		const formats = Array.from({ length: 4 }, (_, index) => {
			const id = `league-${index}`;
			return league(id, [
				leagueStage(roster(2, id), { weeks: 1, matchDays: 1 }),
			]);
		});
		const teams = formats.flatMap(({ id }) => roster(2, id));

		const stages = scheduled(buildCalendar(graph(formats, teams), options));
		expect(
			stages.flatMap(({ series }) => series.map(({ day }) => day)),
		).toEqual([0, 0, 0, 0]);
	});

	it("C4 gives each competition its own four series per day", () => {
		const rosters = ["north", "south"].map((id) => roster(8, id));
		const formats = rosters.map((teams, index) =>
			league(
				index === 0 ? "north" : "south",
				[0, 1, 2, 3].map((pair) => ({
					...leagueStage(
						teams.slice(pair * 2, pair * 2 + 2),
						{ weeks: 1, matchDays: 1 },
						1,
						`pair-${pair}`,
					),
					parallelGroup: "pairs",
				})),
			),
		);

		const stages = scheduled(
			buildCalendar(graph(formats, rosters.flat()), options),
		);
		const days = stages.flatMap(({ series }) => series.map(({ day }) => day));
		expect(days).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
	});

	it("C4 rejects a double round robin that cannot fit before the fixed season end", () => {
		const teams = roster(2);
		const stage = leagueStage(teams, { startWeek: 52, weeks: 2 }, 2);

		expect(
			buildCalendar(graph([league("league", [stage])], teams), options),
		).toMatchObject({
			ok: false,
			error: {
				code: "format-too-long",
				params: {
					competition: "league",
					stage: "split",
					needed: 2,
					available: 1,
				},
			},
		});
	});

	it("C4 uses the stage's smaller daily cap when set", () => {
		const teams = roster(4);
		const stage = leagueStage(teams, {
			weeks: 1,
			matchDays: 5,
			maxSeriesPerDay: 1,
		});

		expect(
			buildCalendar(graph([league("league", [stage])], teams), options),
		).toMatchObject({
			ok: false,
			error: { code: "format-too-long", params: { needed: 6, available: 5 } },
		});
	});
});

describe("calendar properties", () => {
	const alternatives = fc.record({
		size: fc.integer({ min: 2, max: 12 }),
		rounds: fc.constantFrom(1 as const, 2 as const),
		leagues: fc.integer({ min: 1, max: 3 }),
	});

	it.each([
		"team availability",
		"daily capacity",
		"fixture conservation",
		"determinism",
	] as const)("preserves %s across league calendars", async (property) => {
		await fc.assert(
			fc.property(alternatives, ({ size, rounds, leagues }) => {
				const rosters = Array.from({ length: leagues }, (_, i) =>
					roster(size, `league-${i}`),
				);
				const formats = rosters.map((teams, i) =>
					league(`league-${i}`, [leagueStage(teams, { weeks: 52 }, rounds)]),
				);
				const teams = rosters.flat();
				const stages = scheduled(buildCalendar(graph(formats, teams), options));
				const series = stages.flatMap((stage) => stage.series);
				expect(series.length).toBeGreaterThan(0);
				if (property === "determinism") {
					expect(
						buildCalendar(graph(formats, [...teams].reverse()), options),
					).toEqual({
						ok: true,
						stages,
					});
				} else if (property === "fixture conservation") {
					const expected = rosters.flatMap((teamList) =>
						roundRobin(
							teamList.map(({ id }) => id),
							rounds,
						).flatMap(({ fixtures }) => fixtures.map(pairKey)),
					);
					expect(
						series
							.map(({ teams: [a, b] }) =>
								pairKey({ a: a as string, b: b as string }),
							)
							.sort(),
					).toEqual(expected.sort());
					expect(new Set(series.map(({ id }) => id)).size).toBe(series.length);
				} else {
					const byDay = new Map<number, typeof series>();
					for (const match of series) {
						const day = byDay.get(match.day) ?? [];
						day.push(match);
						byDay.set(match.day, day);
					}
					for (const day of byDay.values()) {
						if (property === "daily capacity") {
							const perLeague = new Map<string, number>();
							for (const { id } of day) {
								const league = (JSON.parse(id) as string[])[0] as string;
								perLeague.set(league, (perLeague.get(league) ?? 0) + 1);
							}
							for (const count of perLeague.values())
								expect(count).toBeLessThanOrEqual(4);
						} else {
							const playing = day.flatMap(({ teams }) => teams);
							expect(new Set(playing).size).toBe(playing.length);
						}
					}
				}
			}),
		);
	});
});

describe("calendar bounds and replanning", () => {
	it("reports a cycle formed by league stage order and cross-event qualification", () => {
		const teams = roster(2);
		const first = {
			...leagueStage(teams, { weeks: 1 }, 1, "first"),
			entrants: {
				kind: "standing",
				competition: "cup",
				stage: "final",
				from: 1,
				to: 2,
			},
		} satisfies Stage;
		const second = leagueStage(teams, { startWeek: 1 }, 1, "second");
		const final = {
			...leagueStage(teams, { startWeek: 3 }, 1, "final"),
			entrants: {
				kind: "standing",
				competition: "league",
				stage: "second",
				from: 1,
				to: 2,
			},
		} satisfies Stage;
		const formats = [
			league("league", [first, second]),
			{ ...league("cup", [final]), kind: "international" },
		];

		expect(buildCalendar(graph(formats, teams), options)).toEqual({
			ok: false,
			error: {
				code: "invalid-stage-ref",
				params: { competition: "league", stage: "first" },
			},
		});
	});

	it("reserves each international's full span for its own participants", () => {
		const teams = roster(4);
		const cupTeams = teams.slice(0, 2);
		const finalsTeams = teams.slice(2);
		const origin = leagueStage(
			cupTeams,
			{ startWeek: 3, weeks: 2 },
			1,
			"qualifier",
		);
		const cup = {
			...league("cup", [
				origin,
				{
					...leagueStage(cupTeams, { startWeek: 6, weeks: 1 }, 1, "final"),
					entrants: { kind: "standing", stage: "qualifier", from: 1, to: 2 },
				},
			]),
			kind: "international",
		};
		const secondCup = {
			...league("second-cup", [
				leagueStage([teams[0] as SeasonTeam, ...finalsTeams], {
					startWeek: 8,
					weeks: 1,
				}),
			]),
			kind: "international",
		};

		const result = stageWindows(
			graph([cup, secondCup], teams),
			options.year,
			new Map(),
		);
		expect(
			result.windows?.get(stageKey({ competition: "cup", stage: "final" })),
		).toMatchObject({
			after: new Set([stageKey({ competition: "cup", stage: "qualifier" })]),
			possibleTeams: new Set(["league-1", "league-2"]),
			separateQualifiers: false,
		});
		expect(result.absences).toEqual(
			new Map([
				[
					"league-1",
					[
						{ startDay: 21, endDay: 49 },
						{ startDay: 56, endDay: 63 },
					],
				],
				["league-2", [{ startDay: 21, endDay: 49 }]],
				["league-3", [{ startDay: 56, endDay: 63 }]],
				["league-4", [{ startDay: 56, endDay: 63 }]],
			]),
		);
	});

	it("lets sibling stages run in parallel and makes the next league stage wait for both", () => {
		const teams = roster(6);
		const stages = [
			{
				...leagueStage(teams.slice(0, 2), {}, 1, "left"),
				parallelGroup: "qualifiers",
			},
			{
				...leagueStage(teams.slice(2, 4), { startWeek: 1 }, 1, "right"),
				parallelGroup: "qualifiers",
			},
			leagueStage(teams.slice(4), {}, 1, "next"),
		];
		const result = stageWindows(
			graph([league("league", stages)], teams),
			options.year,
			new Map(),
		);
		const key = (stage: string) => stageKey({ competition: "league", stage });

		expect(result.windows?.get(key("right"))?.after).toEqual(new Set());
		expect(result.windows?.get(key("next"))?.after).toEqual(
			new Set([key("left"), key("right")]),
		);
		expect(result.absences).toEqual(new Map());
		const calendar = scheduled(
			buildCalendar(graph([league("league", stages)], teams), options),
		);
		expect(
			calendar.map(({ ref, series }) => [ref.stage, series[0]?.day]),
		).toEqual([
			["left", 0],
			["right", 7],
			["next", 8],
		]);
	});

	it("reserves the potential qualifiers until the source standings determine the actual teams", () => {
		const teams = roster(3);
		const domestic = {
			...league("league", [leagueStage(teams)]),
			slots: [
				{
					to: "cup",
					rule: "standing",
					count: 2,
					stage: "split",
					cascade: "next",
				},
			],
		};
		const cup = {
			...league("cup", [
				{
					...leagueStage(teams.slice(0, 2), { startWeek: 2 }, 1, "opening"),
					entrants: { kind: "pots", from: ["league"], pots: 2 },
				},
			]),
			kind: "international",
		};
		const model = graph([domestic, cup], teams);
		const key = stageKey({ competition: "cup", stage: "opening" });
		const pending = stageWindows(model, options.year, new Map());
		expect(pending.windows?.get(key)).toMatchObject({
			possibleTeams: new Set(["league-1", "league-2", "league-3"]),
			separateQualifiers: true,
		});
		expect(pending.absences?.has("league-1")).toBe(true);

		const standings = computeStandings({
			teams: teams.map(({ id }) => id),
			results: [
				{ a: "league-2", b: "league-1", winsA: 2, winsB: 0 },
				{ a: "league-3", b: "league-1", winsA: 2, winsB: 0 },
			],
			criteria: ["seriesWins"],
			cuts: [],
			rootSeed: options.seed,
			scope: { competition: 0, season: options.year, stage: 0 },
		});
		const resolved = stageWindows(
			model,
			options.year,
			new Map([
				[stageKey({ competition: "league", stage: "split" }), { standings }],
			]),
		);
		expect(resolved.windows?.get(key)?.possibleTeams).toEqual(
			new Set(["league-2", "league-3"]),
		);
		expect(resolved.absences?.has("league-1")).toBe(false);
	});

	it.each([1969, 10000, 2026.5, Number.NaN])(
		"rejects an invalid season year (%s)",
		(year) => {
			const teams = roster(2);
			expect(
				buildCalendar(graph([league("league", [leagueStage(teams)])], teams), {
					...options,
					year,
				}),
			).toEqual({
				ok: false,
				error: { code: "invalid-format", params: { path: "year" } },
			});
		},
	);

	it.each([
		[1970, 365],
		[9999, 365],
		[2024, 366],
		[2000, 366],
		[2100, 365],
	])("clamps the final window to the Gregorian year %s", (year, endDay) => {
		const teams = roster(2);
		const formats = [
			league("league", [leagueStage(teams, { startWeek: 52, weeks: 2 })]),
		];
		const [stage] = scheduled(
			buildCalendar(graph(formats, teams), { ...options, year }),
		);
		expect(stage).toMatchObject({
			startDay: 364,
			endDay,
			series: [{ day: 364 }],
		});
	});

	it("preserves a played day, skips a cancelled fixture and schedules a new tiebreak after its feeder", () => {
		const teams = roster(3);
		const formats = [league("league", [leagueStage(teams)])];
		const ref = { competition: "league", stage: "split" };
		const key = (id: string) => JSON.stringify(["league", "split", id]);
		const [stage] = scheduled(
			buildCalendar(graph(formats, teams), {
				...options,
				fromDay: 4,
				playedDays: new Map([
					[key("round-1-1"), 2],
					[key("tiebreak"), 7],
				]),
				skipFixture: (stageRef, id) =>
					stageRef.stage === ref.stage && id === "round-2-1",
				extraFixtures: new Map([
					[
						stageKey(ref),
						[
							{
								id: "tiebreak",
								teams: ["league-1", "league-2"],
								entrants: ["league-1", "league-2"],
								after: ["round-3-1"],
								bestOf: 5,
							},
							{
								id: "next-tiebreak",
								teams: ["league-1", "league-3"],
								entrants: ["league-1", "league-3"],
								after: ["tiebreak"],
							},
						],
					],
				]),
			}),
		);
		expect(
			stage?.series.map(({ id, day, bestOf }) => [id, day, bestOf]),
		).toEqual([
			[key("round-1-1"), 2, undefined],
			[key("round-3-1"), 4, undefined],
			[key("tiebreak"), 7, 5],
			[key("next-tiebreak"), 8, undefined],
		]);
	});

	it("moves a series that would take the only day of a later one, and says so", () => {
		const teams = roster(4);
		const key = JSON.stringify(["league", "split", "round-2-1"]);
		const [stage] = scheduled(
			buildCalendar(graph([league("league", [leagueStage(teams)])], teams), {
				...options,
				playedDays: new Map([[key, 0]]),
			}),
		);
		const moved = stage?.series.filter(({ explanation }) =>
			explanation.skipped.some(({ reason }) => reason === "preserve-capacity"),
		);
		expect(stage?.series.find(({ id }) => id === key)?.day).toBe(0);
		expect(moved?.length).toBeGreaterThan(0);
		for (const { day, explanation } of moved ?? []) {
			expect(day).toBeGreaterThan(0);
			expect(explanation.skipped).toContainEqual({
				day: 0,
				reason: "preserve-capacity",
			});
		}
	});

	it("reserves an international for the teams of each of its stages", () => {
		const teams = roster(4);
		const cup = {
			...league("cup", [
				leagueStage(teams.slice(0, 2), { weeks: 1 }, 1, "play-in"),
				leagueStage(teams.slice(2), { startWeek: 1, weeks: 1 }, 1, "main"),
			]),
			kind: "international",
		};
		const { absences } = stageWindows(graph([cup], teams), 2026, new Map());
		expect([...(absences ?? [])]).toEqual(
			teams.map(({ id }) => [id, [{ startDay: 0, endDay: 14 }]]),
		);
	});

	it("reports the minimum length of a chain of otherwise disjoint tiebreakers", () => {
		const teams = roster(10);
		const formats = [
			league("league", [
				leagueStage(teams.slice(0, 2), { weeks: 1, matchDays: 2 }),
			]),
		];
		const key = stageKey({ competition: "league", stage: "split" });
		const fixtures = ["first", "second", "third", "fourth"].map(
			(id, index, ids) => {
				const a = `league-${3 + index * 2}`;
				const b = `league-${4 + index * 2}`;
				return {
					id,
					teams: [a, b] as const,
					entrants: [a, b],
					after: index === 0 ? [] : ids.slice(index - 1, index),
				};
			},
		);
		expect(
			buildCalendar(graph(formats, teams), {
				...options,
				extraFixtures: new Map([[key, fixtures]]),
			}),
		).toEqual({
			ok: false,
			error: {
				code: "format-too-long",
				params: {
					competition: "league",
					stage: "split",
					needed: 4,
					available: 2,
				},
			},
		});
	});

	it("reports how many distinct days each team needs when a double round robin cannot fit", () => {
		const teams = roster(3);
		const formats = [
			league("league", [leagueStage(teams, { weeks: 1, matchDays: 1 }, 2)]),
		];

		expect(buildCalendar(graph(formats, teams), options)).toMatchObject({
			ok: false,
			error: { code: "format-too-long", params: { needed: 4, available: 1 } },
		});
	});

	it("allows the exact competition capacity on the last day of the year", () => {
		const teams = roster(8);
		const stages = Array.from({ length: 4 }, (_, pair) => ({
			...leagueStage(
				teams.slice(pair * 2, pair * 2 + 2),
				{ startWeek: 52 },
				1,
				`pair-${pair}`,
			),
			parallelGroup: "pairs",
		}));
		const result = scheduled(
			buildCalendar(graph([league("league", stages)], teams), options),
		);

		expect(
			result.flatMap(({ series }) => series.map(({ day }) => day)),
		).toEqual([364, 364, 364, 364]);
	});

	it("reports the last competing stage when their combined demand exceeds the final day's capacity", () => {
		const teams = roster(2);
		const stages = Array.from({ length: 5 }, (_, pair) => ({
			...leagueStage(teams, { startWeek: 52 }, 1, `pair-${pair}`),
			parallelGroup: "pairs",
		}));

		expect(
			buildCalendar(graph([league("league", stages)], teams), options),
		).toEqual({
			ok: false,
			error: {
				code: "format-too-long",
				params: {
					competition: "league",
					stage: "pair-4",
					needed: 2,
					available: 1,
				},
			},
		});
	});

	it("returns the calendar in day order when preserved fixtures were played out of order", () => {
		const teams = roster(4);
		const formats = [league("league", [leagueStage(teams)])];
		const first = JSON.stringify(["league", "split", "round-1-1"]);
		const second = JSON.stringify(["league", "split", "round-1-2"]);
		const [stage] = scheduled(
			buildCalendar(graph(formats, teams), {
				...options,
				fromDay: 2,
				playedDays: new Map([
					[first, 1],
					[second, 0],
				]),
			}),
		);

		expect(stage?.series.slice(0, 2).map(({ id, day }) => [id, day])).toEqual([
			[second, 0],
			[first, 1],
		]);
	});

	it("reports when a valid format cannot be replanned inside its window", () => {
		const teams = roster(2);
		const formats = [league("league", [leagueStage(teams, { weeks: 1 })])];
		expect(
			buildCalendar(graph(formats, teams), { ...options, fromDay: 7 }),
		).toEqual({
			ok: false,
			error: {
				code: "format-too-long",
				params: {
					competition: "league",
					stage: "split",
					needed: 8,
					available: 7,
				},
			},
		});
	});
});
