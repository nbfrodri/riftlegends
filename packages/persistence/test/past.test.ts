import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { type Fact, projectFacts } from "@rift-legends/core";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type CareerStore, createCareer, openCareer } from "../index";
import { meta, tempDir } from "./toy";

// Plan 55, K3 in its part (#2085): `past` reads the career as it was when the
// day before closed, whatever the commands its facts came in.

const dir = tempDir();
let careers = 0;
const TEAMS = ["a", "b", "c", "d"];
const season = (year: number) => ({
	type: "season.created",
	year,
	humanTeam: "a",
	teams: TEAMS.map((id, i) => ({
		id,
		competition: "league",
		region: "region",
		rank: i + 1,
	})),
	competitions: [
		{
			id: "league",
			stages: [{ id: "final", play: { type: "singleElim" } }],
		},
	],
});
const line = (player: string, team: string) => ({
	player,
	team,
	champion: "x",
	kills: 1,
	deaths: 1,
	assists: 1,
	gold: 1,
	damage: 1,
	participation: 50,
	vision: 1,
	rating: 70,
});
const game = (a: string, b: string) => ({
	type: "match.ended",
	game: 0,
	winner: a,
	duration: 1800,
	players: [a, b].flatMap((team) =>
		["top", "jungle", "mid", "bot", "support"].map((role) =>
			line(`${team}-${role}`, team),
		),
	),
	decisive: [],
});
const series = (day: number, a: string, b: string) => [
	game(a, b),
	{
		type: "competition.seriesRecorded",
		competition: "league",
		stage: "final",
		day,
		round: 0,
		teams: [a, b],
		winner: a,
		score: [1, 0],
		tiebreaker: false,
	},
];
const finished = {
	type: "competition.stageFinished",
	competition: "league",
	stage: "final",
	standings: TEAMS.map((team, i) => ({
		team,
		rank: i + 1,
		seriesWins: 1,
		seriesLosses: 0,
	})),
};
const hired = { type: "career.managerHired", team: "b", manager: "manager-9" };

/** The days each season plays; the last one ends the league and hires. */
const DAYS = [3, 4, 18];
const pairs = [
	["a", "b"],
	["c", "d"],
	["a", "c"],
] as const;
const log: Fact[] = [
	{ type: "career.created", team: "a" },
	...[2026, 2027].flatMap((year) => [
		season(year),
		...DAYS.flatMap((day) => pairs.flatMap(([a, b]) => series(day, a, b))),
		finished,
		hired,
	]),
].map((fact, position) => ({ ...fact, position }));

const record = (facts: readonly Fact[]) => {
	const expectedPosition = facts[0]?.position ?? 0;
	return {
		position: expectedPosition + facts.length,
		state: "{}",
		gameDate: "2026-01-01",
		last: { expectedPosition, key: "", facts },
	};
};

/** The career saved by commands that end where `cuts` say. */
function saved(facts: readonly Fact[], cuts: readonly number[] = []) {
	const ends = [...new Set([2, ...cuts, facts.length])]
		.filter((end) => end >= 2 && end <= facts.length)
		.sort((a, b) => a - b);
	const path = join(dir(), `career-${careers++}.sqlite`);
	const store = createCareer(path, {
		meta,
		content: "{}",
		record: record(facts.slice(0, 2)),
	});
	for (const [index, end] of ends.slice(1).entries())
		store.save(record(facts.slice(ends[index], end)));
	return { path, store };
}

const read = (store: CareerStore, year: number, day: number) => {
	const past = store.past({ year, day });
	return {
		points: [...(past.rankingPoints() ?? [])].sort(),
		records: ["a-mid", "d-mid"].map((player) => past.recordRows(player)),
		managers: past.managerRows("manager-9", "b"),
		trajectory: past.trajectoryRows(),
	};
};

/** Where the facts of `day` of `year` start; without them, the log's end. */
function startOf(year: number, day: number) {
	const from = log.findIndex(
		(f) => f.type === "season.created" && f.year === year,
	);
	const next = log.findIndex((f, i) => i > from && f.type === "season.created");
	const end = next < 0 ? log.length : next;
	const at = log.findIndex(
		(f, i) =>
			i > from &&
			i < end &&
			f.type.endsWith("Recorded") &&
			Number(f.day) >= day,
	);
	// Its game comes before the series it is recorded in.
	return at < 0 ? end : at - 1;
}

describe("the past of the career", () => {
	it("is that of the day before, whatever is saved of today and however", async () => {
		await fc.assert(
			fc.property(
				fc.constantFrom(2026, 2027),
				fc.integer({ min: 1, max: 20 }),
				fc.array(fc.integer({ min: 3, max: log.length })),
				fc.nat(),
				(year, day, cuts, more) => {
					const start = startOf(year, day);
					const nextDay = DAYS.find((other) => other > day);
					const end =
						day > 18
							? start
							: startOf(year, nextDay && DAYS.includes(day) ? nextDay : day);
					const until = start + (end > start ? more % (end - start + 1) : 0);
					const before = saved(log.slice(0, start));
					const during = saved(log.slice(0, until), cuts);
					try {
						const wanted = read(before.store, year, day);
						expect(read(during.store, year, day)).toEqual(wanted);
						const { context } = projectFacts(null, log.slice(0, start));
						expect(wanted.points).toEqual(
							[...(context?.ranking?.points ?? [])].sort(),
						);
					} finally {
						before.store.close();
						during.store.close();
					}
				},
			),
			{ numRuns: 15 },
		);
	});

	it("tells the end of a competition the day after it", () => {
		const { store } = saved(log.slice(0, startOf(2026, 99)));
		try {
			const [own] = read(store, 2026, 18).records;
			// What its games add up to is still moving: it is not told either.
			expect(own).toEqual({
				honours: [],
				placings: [],
				rosters: [],
				players: [],
				teams: [],
			});
			const later = read(store, 2026, 19);
			expect(later.records[0]?.honours).toHaveLength(1);
			expect(later.records[0]?.rosters).toHaveLength(20);
			expect(read(store, 2026, 18).managers.managers).toHaveLength(1);
			expect(later.managers.managers).toHaveLength(2);
			// The preseason that opens reads the whole season.
			expect(read(store, 2027, 0)).toEqual(later);
		} finally {
			store.close();
		}
	});

	it("leaves out the title won and the club joined today", () => {
		const played = log.slice(0, startOf(2026, 99));
		const joined = {
			type: "career.offerAccepted",
			from: "a",
			to: "b",
			position: played.length,
		};
		const { store } = saved([...played, joined]);
		try {
			const today = store.past({ year: 2026, day: 18 }).trajectoryRows();
			expect(today.honours).toEqual([]);
			expect(today.trajectory).toMatchObject([{ kind: "arrived", team: "a" }]);
			const later = store.past({ year: 2026, day: 19 }).trajectoryRows();
			expect(later.honours).toMatchObject([{ team: "a" }]);
			expect(later.trajectory).toMatchObject([{ team: "a" }, { team: "b" }]);
		} finally {
			store.close();
		}
	});

	it("is the same after reopening with its tables missing", () => {
		const { path, store } = saved(log.slice(0, startOf(2027, 18)));
		const wanted = read(store, 2027, 4);
		store.close();
		const db = new DatabaseSync(path);
		for (const table of ["meta", "ranking_series", "honours"])
			db.exec(`DROP TABLE projections_${table}`);
		db.close();
		const again = openCareer(path);
		try {
			expect(read(again, 2027, 4)).toEqual(wanted);
		} finally {
			again.close();
		}
	});

	it("refuses a season already closed: its days are not told apart", () => {
		const { store } = saved(log);
		try {
			expect(() => store.past({ year: 2026, day: 4 })).toThrow(RangeError);
		} finally {
			store.close();
		}
	});
});
