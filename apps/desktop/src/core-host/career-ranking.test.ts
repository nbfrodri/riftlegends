import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { CareerRanking, CareerTeamRanking } from "@rift-legends/contracts";
import { expect, it, vi } from "vitest";
import {
	careerFolder,
	careerId,
	client,
	forge,
	simulateFirstSeries,
} from "./career.fixtures";

const { host, folder } = careerFolder();
const fresh = { direction: "new", value: 0 };

function career(sql: string) {
	const game = client(host());
	const id = careerId(game.send("career.create", forge));
	const db = new DatabaseSync(join(folder(), `${id}.sqlite`));
	try {
		db.exec(sql);
	} finally {
		db.close();
	}
	return game;
}

it("H1–H2 validate both queries and need an open career", () => {
	const game = client(host());
	expect(game.query("career.ranking", {})).toBeNull();
	expect(game.query("career.teamRanking", { team: "forge" })).toBeNull();
	for (const params of [
		{ region: "" },
		{ limit: 0 },
		{ limit: 1.5 },
		{ team: "forge" },
	])
		expect(game.ask("career.ranking", params)).toMatchObject({
			ok: false,
			error: { code: "invalid-command" },
		});
	expect(game.ask("career.teamRanking", { team: "" })).toMatchObject({
		ok: false,
		error: { code: "invalid-command" },
	});
});

it("H1–H2 use the initial places until a week closes and never duplicate the manager", () => {
	const game = career(`INSERT INTO projections_ranking_series VALUES
		(2026,1,'forge',1,'shoal','rift-league','regular',0,1,1535,5100,16,10000,-8)`);
	expect(game.query("career.ranking", { limit: 1 })).toEqual({
		year: 2026,
		week: null,
		rows: [
			{
				team: "forge",
				region: "rift-league",
				points: 1535,
				place: 1,
				placeChange: fresh,
				pointsChange: fresh,
				bestPlace: 1,
				form: [],
				series: [],
			},
		],
	});
	expect(game.query("career.teamRanking", { team: "shoal" })).toEqual({
		team: "shoal",
		weeks: [{ year: 2026, week: null, place: 2, points: 1525 }],
		series: [],
	});
	expect(game.query("career.teamRanking", { team: "unknown" })).toBeNull();
	expect(
		game.query("career.ranking", { region: "LCK", limit: 1 }).rows,
	).toEqual([]);
});

it("H1 marks the first closed week as new, even when the initial places changed", () => {
	const game = career(`INSERT INTO projections_ranking_weeks VALUES
		(2026,2,'shoal',1536,1),(2026,2,'forge',1524,2)`);
	expect(
		game.query("career.ranking", { region: "rift-league", limit: 1 }),
	).toMatchObject({
		year: 2026,
		week: 2,
		rows: [
			{ team: "shoal", place: 1, placeChange: fresh, pointsChange: fresh },
			{ team: "forge", place: 2, placeChange: fresh, pointsChange: fresh },
		],
	});
});

it("H1–H2 publish the same closed week after reopening without packaged content", () => {
	const core = host();
	const game = client(core);
	const id = careerId(game.send("career.create", forge));
	// The fictional league plays two matchdays per week.
	simulateFirstSeries(game);
	simulateFirstSeries(game);
	expect(game.query("career.ranking", {}).week).toBeNull();
	simulateFirstSeries(game);
	const table = game.query("career.ranking", {});
	const profile = game.query("career.teamRanking", { team: "forge" });
	expect(table.rows).toHaveLength(8);
	expect(table.week).toBe(1);
	expect(profile.weeks).toMatchObject([{ year: 2026, week: 1 }]);
	expect(profile.series).toHaveLength(2);
	core.close();
	const reopened = client(host({ packaged: false }));
	reopened.send("career.load", { id });
	expect(reopened.query("career.ranking", {})).toEqual(table);
	expect(reopened.query("career.teamRanking", { team: "forge" })).toEqual(
		profile,
	);
});

const history = `
	INSERT INTO projections_ranking_weeks VALUES
		(2026,3,'forge',1540,1),(2026,3,'shoal',1525,2),(2027,4,'forge',1500,3),
		(2028,2,'forge',1490,4),(2029,42,'forge',1510,2),
		(2029,42,'shoal',1500,3),(2029,42,'breakwater',1515,1),
		(2030,1,'forge',1510,3),(2030,1,'shoal',1520,1),(2030,1,'breakwater',1512,2);
	INSERT INTO projections_ranking_series VALUES
		(2026,1,'forge',3,'shoal','rift-league','regular',1,0,1535,6000,16,10000,5),
		(2027,2,'forge',4,'shoal','rift-league','regular',0,1,1508,5000,16,10000,-8),
		(2028,3,'forge',2,'shoal','rift-league','regular',1,0,1490,9901,16,10000,0),
		(2029,4,'forge',42,'shoal','worlds','knockout',3,2,1480,5000,40,15000,30),
		(2030,5,'forge',1,'shoal','rift-league','regular',1,0,1510,5000,16,10000,8),
		(2030,6,'forge',1,'breakwater','rift-league','regular',0,1,1518,5000,16,10000,-8),
		(2030,7,'forge',2,'shoal','rift-league','regular',1,0,1510,5000,16,10000,8);
`;

it("reads Home places and movements in one query without historical bests", () => {
	const game = career(history);
	const prepare = vi.spyOn(DatabaseSync.prototype, "prepare");
	try {
		const view = game.query("career.homeRanking", {
			limit: 1,
			rival: "breakwater",
		});
		const reads = prepare.mock.calls.filter(([sql]) =>
			sql.includes("projections_ranking"),
		);
		expect(reads).toHaveLength(1);
		expect(reads[0]?.[0]).not.toMatch(/MIN\s*\(|ranking_series/i);
		expect(view).toEqual({
			rival: 2,
			rows: [
				{ team: "shoal", place: 1, placeChange: { direction: "up", value: 2 } },
				{
					team: "forge",
					place: 3,
					placeChange: { direction: "down", value: 1 },
				},
			],
		});
	} finally {
		prepare.mockRestore();
	}
});

const defeat = {
	year: 2030,
	week: 1,
	opponent: "breakwater",
	competition: "rift-league",
	stage: "regular",
	score: [0, 1],
	before: 1518,
	expected: 5000,
	k: 16,
	m: 10000,
	change: { direction: "down", value: 8 },
};

it("H1 H3 compare the last two active weeks across years, with independent unsigned changes", () => {
	const game = career(history);
	expect(game.query("career.ranking", {})).toMatchObject({
		year: 2030,
		week: 1,
		rows: [
			{
				team: "shoal",
				place: 1,
				placeChange: { direction: "up", value: 2 },
				pointsChange: { direction: "up", value: 20 },
			},
			{
				team: "breakwater",
				place: 2,
				placeChange: { direction: "down", value: 1 },
				pointsChange: { direction: "down", value: 3 },
			},
			{
				team: "forge",
				place: 3,
				points: 1510,
				bestPlace: 1,
				placeChange: { direction: "down", value: 1 },
				pointsChange: { direction: "same", value: 0 },
				form: ["loss", "win", "win", "win", "loss"],
				series: [defeat, { change: { direction: "up", value: 8 } }],
			},
		],
	});
});

it("H2 H3 give all closed weeks oldest first and the last five series newest first", () => {
	const game = career(history);
	expect(game.query("career.teamRanking", { team: "forge" })).toMatchObject({
		team: "forge",
		weeks: [
			{ year: 2026, week: 3, place: 1 },
			{ year: 2027, week: 4, place: 3 },
			{ year: 2028, week: 2, place: 4 },
			{ year: 2029, week: 42, place: 2 },
			{ year: 2030, week: 1, place: 3 },
		],
		series: [
			defeat,
			{ week: 1 },
			{ competition: "worlds", change: { direction: "up", value: 30 } },
			{ change: { direction: "same", value: 0 } },
			{ year: 2027 },
		],
	});
});

it("H2 a club without series keeps its closed weeks, as the world table does", () => {
	const game = career(history);
	const profile = game.query("career.teamRanking", { team: "shoal" });
	expect(profile).toEqual({
		team: "shoal",
		weeks: [
			{ year: 2026, week: 3, place: 2, points: 1525 },
			{ year: 2029, week: 42, place: 3, points: 1500 },
			{ year: 2030, week: 1, place: 1, points: 1520 },
		],
		series: [],
	});
	const { rows } = game.query("career.ranking", {}) as unknown as CareerRanking;
	const { weeks } = profile as unknown as CareerTeamRanking;
	expect(rows.find(({ team }) => team === "shoal")).toMatchObject({
		place: weeks.at(-1)?.place,
		points: weeks.at(-1)?.points,
		bestPlace: Math.min(...weeks.map(({ place }) => place)),
	});
});

it("H4 skip unrelated teams, old snapshots and open series even after five seasons", () => {
	// SQLite refuses to return these integers as JS numbers. A full read fails.
	const game = career(
		history +
			`
		UPDATE projections_ranking_weeks SET points=9007199254740993 WHERE year=2026 AND team='forge';
		UPDATE projections_ranking_series SET k=9007199254740993 WHERE position IN (1,7);
		INSERT INTO projections_ranking_series VALUES
			(2030,6,'breakwater',1,'forge','rift-league','regular',1,0,1504,5000,9007199254740993,10000,8);
	`,
	);
	expect(game.query("career.ranking", { limit: 1 }).rows).toMatchObject([
		{ team: "shoal", place: 1 },
		{ team: "forge", place: 3, bestPlace: 1 },
	]);
	expect(game.query("career.teamRanking", { team: "shoal" }).series).toEqual(
		[],
	);
});

it("H4 only the weekly breakdown needs a sixth series in the same week", () => {
	const busyWeek = `
		INSERT INTO projections_ranking_weeks VALUES (2026,0,'forge',1583,1);
		INSERT INTO projections_ranking_series
		SELECT 2026, value, 'forge', 0, 'shoal', 'rift-league', 'regular',
			1, 0, 1535, 5000, 16, 10000, 8 FROM json_each('[1,2,3,4,5,6]');
	`;
	const game = career(busyWeek);
	expect(game.query("career.ranking", {})).toMatchObject({
		week: 0,
		rows: [{ form: Array(5).fill("win"), series: Array(6).fill({ week: 0 }) }],
	});
	const other = career(`${busyWeek}
		UPDATE projections_ranking_series SET k=9007199254740993 WHERE position=1;
	`);
	expect(
		other.query("career.teamRanking", { team: "forge" }).series,
	).toHaveLength(5);
});

it("H2 a closed week places a team that never played, whatever the board's history", () => {
	// A change of club empties the board's history (plan 14 §6).
	const game = career(
		`INSERT INTO projections_ranking_weeks VALUES (2025,3,'shoal',1525,2)`,
	);
	expect(game.query("career.teamRanking", { team: "shoal" }).weeks).toEqual([
		{ year: 2025, week: 3, place: 2, points: 1525 },
	]);
});

it("H1 adds no club for a sacked manager", () => {
	const core = host();
	const game = client(core);
	const id = careerId(game.send("career.create", forge));
	core.close();
	const db = new DatabaseSync(join(folder(), `${id}.sqlite`));
	db.exec(`${history}
		UPDATE state SET state = json_set(state, '$.sacked', json('{"season":2026,"reason":"grave"}'))`);
	db.close();
	const reopened = client(host());
	reopened.send("career.load", { id });
	expect(reopened.query("career.ranking", { limit: 1 }).rows).toMatchObject([
		{ team: "shoal" },
	]);
});
