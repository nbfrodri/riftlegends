import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { buildDoubleElim, buildSingleElim } from "./bracket";
import { clashing } from "./separate-leagues";
import {
	drawStageGroup,
	openingPairs,
	seedGroups,
	seedStage,
	split,
} from "./stage-draw";
import type { StageNode } from "./stage-model";

const groupPlay = {
	type: "groups",
	size: 4,
	count: 2,
	seeding: "snake",
	inner: { rounds: 1, bestOf: 3 },
} as const;

const node: StageNode = {
	ref: { competition: "cup", stage: "groups" },
	stage: {
		id: "groups",
		window: { startWeek: 0, weeks: 2, matchDays: 7, maxSeriesPerDay: 4 },
		entrants: { kind: "fixed", teams: ["a", "b", "c", "d"] },
		play: groupPlay,
		draw: { pots: 2, avoidSameLeague: true },
	},
	competitionIndex: 3,
	stageIndex: 0,
	tiebreak: [],
	bracket: undefined,
};

const sixTeamDraw: StageNode = {
	...node,
	stage: {
		...node.stage,
		entrants: { kind: "fixed", teams: ["0", "1", "2", "3", "4", "5"] },
		play: { ...groupPlay, size: 6 },
		draw: { pots: 3, avoidSameLeague: true },
	},
};

const entry = (team: string, league: string, region: string, pot: number) => ({
	team,
	league,
	region,
	pot,
});

const field = [
	entry("a", "lck", "kr", 1),
	entry("b", "lpl", "cn", 1),
	entry("c", "pcs", "tw", 2),
	entry("d", "lck", "kr", 2),
];

const withoutDraw = (stage: StageNode): StageNode => {
	const { draw: _, ...rest } = stage.stage;
	return { ...stage, stage: rest };
};

describe("stage draw", () => {
	it("splits the seeds into consecutive, balanced pots with the extra places first", async () => {
		await fc.assert(
			fc.property(
				fc.integer({ min: 0, max: 32 }),
				fc.integer({ min: 1, max: 12 }),
				(size, count) => {
					const items = Array.from({ length: size }, (_, index) => index);
					const pots = split(items, count);
					const sizes = pots.map((pot) => pot.length);
					expect(pots).toHaveLength(count);
					expect(pots.flat()).toEqual(items);
					expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
					expect((sizes[0] ?? 0) - (sizes.at(-1) ?? 0)).toBeLessThanOrEqual(1);
				},
			),
		);
	});

	it("shuffles within pots and gives each entrant its place in the drawn seed order", () => {
		const teams = field.map(({ pot: _, ...team }) => team);
		const draw = seedStage(node, teams, 42, 2026);
		expect(draw).toMatchObject([
			{ seed: 1, pot: 1 },
			{ seed: 2, pot: 1 },
			{ seed: 3, pot: 2 },
			{ seed: 4, pot: 2 },
		]);
		expect(
			draw
				.slice(0, 2)
				.map(({ team }) => team)
				.sort(),
		).toEqual(["a", "b"]);
		expect(
			draw
				.slice(2)
				.map(({ team }) => team)
				.sort(),
		).toEqual(["c", "d"]);
		expect(seedStage(node, teams, 42, 2026)).toEqual(draw);
		const orders = Array.from({ length: 16 }, (_, seed) =>
			seedStage(node, teams, seed, 2026)
				.map(({ team }) => team)
				.join(""),
		);
		expect(new Set(orders).size).toBeGreaterThan(1);
		expect(seedStage(withoutDraw(node), teams, 42, 2026)).toEqual(
			teams.map((team, index) => ({ ...team, seed: index + 1 })),
		);
	});

	it("keeps the plain snake when avoidance is disabled and repairs a clash when enabled", () => {
		expect(seedGroups(withoutDraw(node), field)).toEqual({
			groups: [
				["a", "d"],
				["b", "c"],
			],
			relaxed: [],
		});
		expect(seedGroups(node, field)).toEqual({
			groups: [
				["a", "c"],
				["b", "d"],
			],
			relaxed: [],
		});
		const distinct = [...field.slice(0, 3), entry("d", "lec", "eu", 2)];
		expect(seedGroups(node, distinct)).toEqual(
			seedGroups(withoutDraw(node), distinct),
		);
	});

	it("keeps contiguous seeded pools for ranked groups and skips groups for league play", () => {
		const ranked: StageNode = {
			...node,
			stage: { ...node.stage, play: { ...groupPlay, seeding: "ranked" } },
		};
		const league: StageNode = {
			...node,
			stage: {
				...node.stage,
				play: { type: "roundRobin", size: 4, rounds: 1, bestOf: 3 },
			},
		};
		expect(seedGroups(ranked, field)).toEqual({
			groups: [
				["a", "b"],
				["c", "d"],
			],
			relaxed: [],
		});
		expect(seedGroups(league, field)).toEqual({
			groups: undefined,
			relaxed: [],
		});
	});

	it("finds a clash-free assignment whenever two groups can take one team from each pot", async () => {
		const affiliation = fc.record({
			league: fc.integer({ min: 1, max: 4 }),
			region: fc.integer({ min: 1, max: 4 }),
		});
		await fc.assert(
			fc.property(
				fc.array(affiliation, { minLength: 6, maxLength: 6 }),
				(affiliations) => {
					const teams = affiliations.map(({ league, region }, i) =>
						entry(
							String(i),
							String(league),
							String(region),
							i < 2 ? 1 : i < 4 ? 2 : 3,
						),
					);
					const clean = (ids: readonly string[]) => {
						const members = teams.filter(({ team }) => ids.includes(team));
						return (
							new Set(members.map(({ league }) => league)).size ===
								ids.length &&
							new Set(members.map(({ region }) => region)).size === ids.length
						);
					};
					// With two groups the teams left over form the second group.
					const possible = [
						["0", "2", "4"],
						["0", "2", "5"],
						["0", "3", "4"],
						["0", "3", "5"],
					].some(
						(ids) =>
							clean(ids) &&
							clean(
								teams
									.map(({ team }) => team)
									.filter((team) => !ids.includes(team)),
							),
					);
					const { groups, relaxed } = seedGroups(sixTeamDraw, teams);
					expect(groups?.flat().sort()).toEqual(["0", "1", "2", "3", "4", "5"]);
					expect(
						groups?.map((ids) => ids.map((id) => teams[Number(id)]?.pot)),
					).toEqual([
						[1, 2, 3],
						[1, 2, 3],
					]);
					expect(groups?.every(clean)).toBe(possible);
					expect(relaxed).toEqual(possible ? [] : ["league"]);
				},
			),
			{ seed: 670 },
		);
	});

	it.each([
		["shared league", "lck", "jp", true],
		["shared region", "ljl", "kr", true],
		["different affiliations", "ljl", "jp", false],
	] as const)(
		"detects whether two teams clash with %s",
		(_, league, region, expected) => {
			expect(
				clashing([entry("a", "lck", "kr", 1), entry("b", league, region, 2)]),
			).toBe(expected);
		},
	);

	it("reduces avoidable clashes while preserving pots when one clash is unavoidable", () => {
		const teams = [
			entry("a", "lck", "kr", 1),
			entry("b", "lpl", "cn", 1),
			entry("c", "lpl", "cn", 2),
			entry("d", "lck", "kr", 2),
			entry("e", "lck", "kr", 3),
			entry("f", "lec", "eu", 3),
		];
		const drawn = seedGroups(sixTeamDraw, teams);
		expect(drawn.relaxed).toEqual(["league"]);
		expect(drawn.groups?.flat().sort()).toEqual(["a", "b", "c", "d", "e", "f"]);
		const byTeam = new Map(teams.map((team) => [team.team, team]));
		const groups = drawn.groups?.map((ids) =>
			ids.map((id) => byTeam.get(id) as (typeof teams)[number]),
		);
		expect(groups?.map((group) => group.map(({ pot }) => pot))).toEqual([
			[1, 2, 3],
			[1, 2, 3],
		]);
		expect(groups?.map(clashing).sort()).toEqual([false, true]);
	});

	it("draws each sibling from the same field and reports only its own unavoidable clash", () => {
		const teams = [
			...field.slice(0, 2),
			entry("c", "lck", "kr", 2),
			entry("d", "lck", "kr", 2),
		];
		const second = {
			...node,
			stageIndex: 1,
			ref: { ...node.ref, stage: "groups-b" },
		};
		const a = drawStageGroup(node, teams, { index: 1, count: 2 }, 9, 2026);
		const b = drawStageGroup(second, teams, { index: 2, count: 2 }, 9, 2026);
		expect(
			[...a.entrants, ...b.entrants].map(({ team }) => team).sort(),
		).toEqual(["a", "b", "c", "d"]);
		for (const group of [a, b]) {
			expect(group.entrants.map(({ pot, seed }) => [pot, seed])).toEqual([
				[1, 1],
				[2, 2],
			]);
			expect(group.relaxed).toEqual(
				group.entrants.some(({ team }) => team === "a") ? ["league"] : [],
			);
		}
	});

	it("publishes only actual opening pairings when the top seed has a bye", () => {
		const bracket = buildSingleElim({
			type: "singleElim",
			size: 3,
			bestOf: [3, 5],
		});
		expect(
			openingPairs({ ...node, bracket }, ["top", "second", "third"]),
		).toEqual([["second", "third"]]);
		expect(openingPairs(node, ["top", "second", "third"])).toEqual([]);
	});

	it("keeps a lower-bracket play-in out of the opening draw", () => {
		const bracket = buildDoubleElim({
			type: "doubleElim",
			size: 6,
			upper: [3],
			lower: [3, 3, 3, 5],
			drop: [[3]],
			lowerSeeds: [2, 1, 1, 0],
			grandFinal: 5,
			reset: false,
		});
		const teams = ["a", "b", "c", "d", "e", "f"];

		expect(openingPairs({ ...node, bracket }, teams)).toEqual([["a", "b"]]);
	});

	it("replays the seeded pot ordering and sibling group draw from the saved competition and season", () => {
		const teams = ["a", "b", "c", "d", "e", "f", "g", "h"].map((team) => ({
			team,
			league: team,
			region: team,
		}));
		const potted: StageNode = {
			...node,
			stageIndex: 2,
			stage: {
				...node.stage,
				entrants: { kind: "fixed", teams: teams.map(({ team }) => team) },
				play: { ...groupPlay, size: 8, count: 4 },
			},
		};
		const sibling: StageNode = {
			...potted,
			stage: {
				...potted.stage,
				entrants: {
					kind: "fixed",
					teams: teams.map(({ team }) => team),
					group: { index: 3, count: 4 },
				},
				play: { type: "singleElim", size: 2, bestOf: [3] },
			},
		};
		const replay = [2026, 2027].map((season) => ({
			potOrder: seedStage(potted, teams, 670, season)
				.map(({ team }) => team)
				.join(""),
			group: drawStageGroup(sibling, teams, { index: 3, count: 4 }, 670, season)
				.entrants.map(({ team }) => team)
				.join(""),
		}));

		expect(replay).toEqual([
			{ potOrder: "cdabehfg", group: "bg" },
			{ potOrder: "bdcafgeh", group: "de" },
		]);
	});
});
