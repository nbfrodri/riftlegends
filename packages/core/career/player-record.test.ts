import type { RealHonours } from "@rift-legends/contracts";
import { describe, expect, it, vi } from "vitest";
import type { StageGraph } from "../competition/stage-model";
import { fromInt } from "../math/fixed";
import { popularity } from "../players/popularity";
import * as yearly from "./awards";
import { type CareerRows, playerRecords } from "./player-record";

// Plan 27, R1 to R3, and plan 16, F4 (#1721): what a player has won before
// the career and in it, and the record his popularity is worked out of.

const graph: StageGraph = {
	nodes: new Map(),
	dependencies: new Map(),
	teams: new Map(),
	leagues: new Set(["LCK"]),
	awards: new Map(),
	incoming: new Map(),
};

const honours: RealHonours = {
	competitions: [
		{
			year: 2015,
			event: "worlds",
			name: "Worlds 2015",
			champion: { name: "SK Telecom T1", id: "T1" },
			runnerUp: { name: "KOO Tigers", id: "KOO Tigers" },
		},
		{
			year: 2016,
			event: "league",
			name: "LCK 2016 Spring",
			champion: { name: "SK Telecom T1", id: "T1" },
			runnerUp: { name: "ROX Tigers", id: "ROX Tigers" },
		},
	],
	players: [
		{
			player: "faker",
			titles: [0],
			lostFinals: [],
			awards: [[1, "finalsMvp"]],
			starterYears: [2015, 2027],
		},
		{
			player: "smeb",
			titles: [],
			lostFinals: [1],
			awards: [],
			starterYears: [],
		},
	],
};

const none: CareerRows = {
	honours: [],
	placings: [],
	rosters: [],
	players: [],
	teams: [],
};
const mvp = { player: "x", team: "T1" } as CareerRows["honours"][number]["mvp"];

/** A competition T1 won against Gen.G, with the games each player had. */
function played(
	year: number,
	competition: string,
	games: Readonly<Record<string, readonly [team: string, games: number]>>,
	final: CareerRows["honours"][number]["mvp"] = mvp,
): CareerRows {
	const key = { year, competition };
	const lines = Object.entries(games);
	return {
		honours: [{ ...key, team: "T1", position: 9, mvp: final }],
		placings: ["T1", "Gen.G"].map((team, i) => ({
			...key,
			team,
			stage: "end",
			rank: i + 1,
			position: 9,
		})),
		rosters: lines.map(([player, [team, count]]) => ({
			...key,
			team,
			player,
			role: "mid",
			games: count,
			wins: 0,
			best: player === "faker" ? 2 : 0,
		})),
		players: lines.map(([player, [, count]]) => ({
			...key,
			player,
			role: "mid",
			games: count,
			rating: 70 * count,
			kills: 0,
			deaths: 0,
			assists: 0,
		})),
		teams: ["T1", "Gen.G"].map((team) => ({ ...key, team, games: 20 })),
	};
}
const join = (...all: CareerRows[]): CareerRows => ({
	honours: all.flatMap((rows) => rows.honours),
	placings: all.flatMap((rows) => rows.placings),
	rosters: all.flatMap((rows) => rows.rosters),
	players: all.flatMap((rows) => rows.players),
	teams: all.flatMap((rows) => rows.teams),
});

const recordOf = (
	player: string,
	rows = none,
	real: RealHonours | undefined = honours,
	levels: readonly number[] = [],
) =>
	playerRecords({ honours: real, firstSeason: 2027, graph, rows })(
		player,
		levels,
	);

vi.mock("./awards", async (original) => {
	const module = await original<typeof yearly>();
	return { ...module, yearAwards: vi.fn(module.yearAwards) };
});

it("works the awards of a year out once, however many players are asked about (plan 30, D4)", () => {
	const rows = join(
		played(2027, "LCK", { faker: ["T1", 20], chovy: ["Gen.G", 20] }),
		played(2028, "LCK", { faker: ["T1", 20], chovy: ["Gen.G", 20] }),
	);
	const source = { honours, firstSeason: 2027, graph, rows };
	vi.mocked(yearly.yearAwards).mockClear();
	const of = playerRecords(source);
	const all = ["faker", "chovy", "canyon", "regen"].map((id) => of(id, []));
	expect(yearly.yearAwards).toHaveBeenCalledTimes(2);
	expect(all[0]).toEqual(recordOf("faker", rows));
	expect(all[1]).toEqual(recordOf("chovy", rows));
});

describe("before the career", () => {
	it("R1: tells each honour with its competition, team of that time and club", () => {
		expect(recordOf("faker").real).toEqual({
			titles: [
				{
					year: 2015,
					event: "worlds",
					tournament: "worlds",
					competition: "Worlds 2015",
					team: "SK Telecom T1",
					club: "T1",
				},
			],
			lostFinals: [],
			awards: [
				{
					year: 2016,
					event: "league",
					competition: "LCK 2016 Spring",
					award: "finalsMvp",
				},
			],
			starterYears: [2015],
		});
	});

	it("D4: the real honours end the year before the career's first season", () => {
		const club = { name: "T1", id: "T1" };
		const ofYear = (year: number) =>
			[
				{ year, event: "league", name: `LCK ${year}`, champion: club },
				{ year, event: "msi", name: `MSI ${year}`, runnerUp: club },
			] as const;
		const real: RealHonours = {
			competitions: [...ofYear(2026), ...ofYear(2027)],
			players: [
				{
					player: "faker",
					titles: [0, 2],
					lostFinals: [1, 3],
					awards: [
						[0, "leagueMvp"],
						[2, "leagueMvp"],
					],
					starterYears: [2026, 2027],
				},
			],
		};
		const rows = played(2027, "LCK", { faker: ["T1", 20] });
		const { real: before, career, record } = recordOf("faker", rows, real);
		expect(before).toMatchObject({
			titles: [{ competition: "LCK 2026" }],
			lostFinals: [{ competition: "MSI 2026" }],
			awards: [{ competition: "LCK 2026" }],
			starterYears: [2026],
		});
		expect(before?.titles).toHaveLength(1);
		expect(before?.lostFinals).toHaveLength(1);
		expect(before?.awards).toHaveLength(1);
		// The LCK won by playing is the only one of its year.
		expect(career.titles).toMatchObject([{ year: 2027, competition: "LCK" }]);
		expect(
			record.titles.filter(({ event }) => event === "league"),
		).toHaveLength(2);
		expect(record.starterYears).toBe(2);
	});

	it("R1: a lost final carries the team that lost it, not the champion", () => {
		expect(recordOf("smeb").real).toMatchObject({
			titles: [],
			lostFinals: [
				{
					event: "league",
					competition: "LCK 2016 Spring",
					team: "ROX Tigers",
					club: "ROX Tigers",
				},
			],
		});
	});

	it.each([
		["LCK 2015 Spring", "LCK"],
		["Champions 2014 Winter", "LCK"],
		["EU LCS 2018 Spring", "LEC"],
		["NA LCS 2017 Summer", "LCS"],
		["LTA North 2025 Split 2", "LCS"],
		["LTA South 2025 Split 2", "CBLOL"],
		["LTA 2025 Split 1", "LTA"],
		["LMS 2016 Summer", "LMS"],
	])("%s is a title of the %s of today", (name, tournament) => {
		const club = { name: "T1", id: "T1" };
		const real: RealHonours = {
			competitions: [
				{ year: 2015, event: "league", name, champion: club, runnerUp: club },
			],
			players: [
				{
					player: "faker",
					titles: [0],
					lostFinals: [],
					awards: [],
					starterYears: [],
				},
			],
		};
		expect(recordOf("faker", none, real).real?.titles).toMatchObject([
			{ tournament, competition: name },
		]);
	});

	it("R1: a player without any, or a regen, has empty lists", () => {
		expect(recordOf("regen").real).toEqual({
			titles: [],
			lostFinals: [],
			awards: [],
			starterYears: [],
		});
	});

	it("R3: a career without them says so, and its own honours are the same", () => {
		const rows = played(2027, "LCK", { faker: ["T1", 20] });
		const old = playerRecords({
			honours: undefined,
			firstSeason: 2027,
			graph,
			rows,
		})("faker", []);
		expect(old.real).toBeNull();
		expect(old.career).toEqual(recordOf("faker", rows).career);
		expect(old.career.titles).toHaveLength(1);
	});
});

describe("in the career", () => {
	it("D1: only who played has the title or the lost final", () => {
		const rows = played(2027, "worlds", {
			faker: ["T1", 1],
			chovy: ["Gen.G", 1],
			canyon: ["KT", 5],
		});
		const title = {
			year: 2027,
			event: "worlds",
			tournament: "worlds",
			competition: "worlds",
		};
		expect(recordOf("faker", rows).career.titles).toEqual([
			{ ...title, team: "T1", club: "T1" },
		]);
		expect(recordOf("chovy", rows).career.lostFinals).toEqual([
			{ ...title, team: "Gen.G", club: "Gen.G" },
		]);
		for (const player of ["canyon", "substitute"])
			expect(recordOf(player, rows).career).toMatchObject({
				titles: [],
				lostFinals: [],
			});
	});

	it("a player of both finalists keeps the title only", () => {
		const rows = join(played(2027, "msi", { faker: ["T1", 1] }), {
			...none,
			rosters: played(2027, "msi", { faker: ["Gen.G", 3] }).rosters,
		});
		expect(recordOf("faker", rows).career).toMatchObject({
			titles: [{ event: "msi" }],
			lostFinals: [],
		});
	});

	it("the second of a table lost no final", () => {
		const rows = played(2027, "LCK", { chovy: ["Gen.G", 9] }, null);
		expect(recordOf("chovy", rows).career.lostFinals).toEqual([]);
	});

	it("the awards of a league count, and of an international only the final's", () => {
		const own = { ...mvp, player: "faker" } as typeof mvp;
		const games = { faker: ["T1", 20] } as const;
		const kinds = (competition: string) =>
			recordOf(
				"faker",
				played(2027, competition, games, own),
			).career.awards.map(({ award }) => award);
		expect(kinds("LCK")).toEqual(["leagueMvp", "finalsMvp", "allPro1"]);
		expect(kinds("first-stand")).toEqual(["finalsMvp"]);
	});
});

describe("the record of the popularity (plan 16, F4)", () => {
	it("adds up both, without the real year the career plays", () => {
		const rows = join(
			played(2027, "LCK", { faker: ["T1", 20] }),
			// 20 games, but only 19 of a main league.
			played(2028, "LCK", { faker: ["T1", 19] }),
			played(2028, "worlds", { faker: ["T1", 1] }),
		);
		const { record } = recordOf("faker", rows, honours, [88, 91]);
		expect(record).toMatchObject({
			awards: {
				leagueMvp: 2,
				finalsMvp: 1,
				allPro1: 2,
				allPro2: 0,
				allPro3: 0,
			},
			starterYears: 2,
			peakLevel: 91,
		});
		expect(record.titles.map(({ event }) => event)).toEqual([
			"worlds",
			"league",
			"league",
			"worlds",
		]);
		// 26 of titles, 10 of awards, 2 years as a starter and 8 of level.
		expect(popularity(record)).toMatchObject({
			points: fromInt(46),
			level: "star",
		});
	});

	it("is all zero for someone unknown", () => {
		expect(recordOf("regen").record).toEqual({
			titles: [],
			lostFinals: [],
			awards: {
				leagueMvp: 0,
				finalsMvp: 0,
				allPro1: 0,
				allPro2: 0,
				allPro3: 0,
			},
			starterYears: 0,
			peakLevel: 0,
		});
	});
});
