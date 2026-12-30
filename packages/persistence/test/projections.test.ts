import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, StatementSync } from "node:sqlite";
import {
	type Fact,
	PROJECTED_FACTS,
	type Projections,
	projectFacts,
} from "@rift-legends/core";
import * as fc from "fast-check";
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
	careerCore,
	playToTheEnd,
	shortLeague,
} from "../../core/career/career.fixtures";
import { preseasonRanking } from "../../core/career/ranking";
import { careerContent } from "../../core/career/saved-career";
import { packagedDraftContent } from "../../core/content";
import { CONTENT_VERSION } from "../../core/version";
import {
	CareerUnreadable,
	type CommandRecord,
	careerLibrary,
	createCareer,
	openCareer,
} from "../index";
import { readProjections } from "../projection-reads";
import { syncProjections } from "../projections";
import {
	content,
	label,
	meta,
	peek,
	projections,
	snapshotTo,
	storedFacts,
	tempDir,
} from "./toy";

// Plan 13, R1 and R2 (#731) with a real SQLite file: the projections that
// each save adds to are the ones a fold of every fact gives, after any
// number of reopens; their tables can be dropped and are rebuilt on open.

/** The sums of version 4, in their column order. */
const PLAYER_SUMS = [
	"games",
	"wins",
	"seconds",
	"kills",
	"deaths",
	"assists",
	"gold",
	"damage",
	"vision",
	"teamKills",
	"teamDeaths",
	"teamGold",
	"teamDamage",
	"csGames",
	"csSeconds",
	"cs",
	"detailedGames",
	"detailedSeconds",
	"damageTaken",
	"teamDamageTaken",
	"soloKills",
	"firstBloodKills",
	"firstBloodAssists",
	"wardGames",
	"wardSeconds",
	"wardsPlaced",
	"wardsCleared",
	"controlWards",
	"games10",
	"goldDiff10",
	"csDiff10",
	"xpDiff10",
	"games15",
	"goldDiff15",
	"csDiff15",
	"xpDiff15",
];
const TEAM_SUMS = [
	"games",
	"wins",
	"seconds",
	"firstBloods",
	"firstTowers",
	"firstDragons",
	"heralds",
	"firstBarons",
	"dragons",
	"dragonsAgainst",
	"dragonGames",
	"detailedGames",
];

const dir = tempDir();
let files = 0;
/** A new career file in the test's folder. */
const file = () => join(dir(), `career-${files++}.sqlite`);

/** The facts of a fictional career played to its end. */
let log: Fact[] = [];
beforeAll(() => {
	const career = careerCore();
	log = [
		...career.send("career.create", {
			team: "forge",
			content: "fictional",
			seed: 7,
		}),
		...playToTheEnd(career, "forge"),
	] as Fact[];
}, 60_000);

/** One command that adds `facts` to the career. */
const record = (facts: readonly Fact[]): CommandRecord => {
	const [first] = facts;
	if (!first) throw new Error("A command with no facts");
	return {
		position: first.position + facts.length,
		state: "{}",
		gameDate: "2026-01-01",
		last: { expectedPosition: first.position, key: "", facts },
	};
};

/**
 * Saves `log` in `path` as commands cut at `cuts`, closing and reopening the
 * file before the commands that `reopen` marks.
 */
function save(path: string, cuts: readonly number[], reopen: boolean[] = []) {
	const bounds = [0, ...[...cuts].sort((a, b) => a - b), log.length];
	const [first, ...rest] = bounds
		.slice(1)
		.map((end, index) => log.slice(bounds[index], end));
	if (!first) throw new Error("no commands");
	let store = createCareer(path, { meta, content, record: record(first) });
	rest.forEach((facts, index) => {
		if (reopen[index]) {
			store.close();
			store = openCareer(path);
		}
		store.save(record(facts));
	});
	store.close();
	return path;
}

/** The rows of one fold of every fact, in the order the store reads them. */
function folded(): Projections {
	const { rows } = projectFacts(null, log);
	const by =
		<T>(key: (row: T) => string) =>
		(a: T, b: T) =>
			key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0;
	const byTeam = by((r: { team: string }) => r.team);
	return {
		weeks: rows.weeks,
		mail: rows.mail,
		moves: rows.moves,
		placings: [...rows.placings].sort(
			by((r) => [r.year, r.competition, r.stage, r.team].join(" ")),
		),
		rosters: [...rows.rosters].sort(
			by((r) =>
				[r.year, r.competition, r.team, r.player, r.role, r.split].join(" "),
			),
		),
		titles: rows.titles,
		honours: [...rows.honours].sort(
			by(({ year, competition }) => `${year} ${competition}`),
		),
		players: [...rows.players].sort(
			by(
				({ year, competition, player, role, champion }) =>
					`${year} ${competition} ${player} ${role} ${champion}`,
			),
		),
		teams: [...rows.teams].sort(
			by(({ year, competition, team }) => `${year} ${competition} ${team}`),
		),
		headToHead: [...rows.headToHead].sort(
			by(({ year, teams }) => `${year} ${teams.join(" ")}`),
		),
		trajectory: rows.trajectory,
		managers: rows.managers,
		rankingSeries: [...rows.rankingSeries].sort(
			(a, b) => a.position - b.position || byTeam(a, b),
		),
		rankingWeeks: [...rows.rankingWeeks].sort(
			(a, b) => a.week - b.week || byTeam(a, b),
		),
	};
}

/** Rosters with the splits of each competition added up. */
function withoutSplits(rosters: Projections["rosters"]) {
	const rows = new Map<
		string,
		ReturnType<ReturnType<typeof openCareer>["recordRows"]>["rosters"][number]
	>();
	for (const row of rosters) {
		const { year, competition, team, player, role, games, wins, best } = row;
		const key = JSON.stringify([year, competition, team, player, role]);
		const sum = rows.get(key);
		rows.set(key, {
			...{ year, competition, team, player, role },
			games: games + (sum?.games ?? 0),
			wins: wins + (sum?.wins ?? 0),
			best: best + (sum?.best ?? 0),
		});
	}
	return [...rows.values()];
}

const projectionTables = (db: DatabaseSync) =>
	db
		.prepare(
			"SELECT name FROM sqlite_schema WHERE type = 'table' AND name LIKE 'projections%' ORDER BY name",
		)
		.all()
		.map((row) => row.name as string);

/** Runs `sql` on the file through its own connection. */
const edit = (path: string, sql: string) => {
	const db = new DatabaseSync(path);
	try {
		db.exec(sql);
	} finally {
		db.close();
	}
};

describe("projections saved with each command (R1)", () => {
	it("keeps the full projection scan off the store API", () => {
		const store = openCareer(save(file(), []));
		try {
			expect(store).not.toHaveProperty("projections");
		} finally {
			store.close();
		}
	});

	it("add up to one fold of every fact, whatever the commands and reopens", async () => {
		const expected = folded();
		expect(expected.honours.length).toBeGreaterThan(0);
		expect(expected.players.length).toBeGreaterThan(0);
		expect(expected.teams.length).toBeGreaterThan(0);
		expect(expected.headToHead.length).toBeGreaterThan(0);
		expect(expected.trajectory.length).toBeGreaterThan(0);
		expect(expected.weeks.length).toBeGreaterThan(1);
		await fc.assert(
			fc.property(
				fc.uniqueArray(fc.integer({ min: 1, max: log.length - 1 }), {
					maxLength: 40,
				}),
				fc.array(fc.boolean(), { maxLength: 40 }),
				(cuts, reopen) => {
					expect(projections(save(file(), cuts, reopen))).toEqual(expected);
				},
			),
			{ numRuns: 15 },
		);
	}, 60_000);

	it("keeps every retirement at the same fact position and staff swaps after a rebuild (P6, P8)", () => {
		const path = save(file(), []);
		const start = log.length;
		const facts: Fact[] = [
			{
				position: start,
				type: "staff.assigned",
				team: "forge",
				post: { role: "assistantCoach" },
				person: "first",
				after: { headCoach: "second" },
			},
			{
				position: start + 1,
				type: "players.retired",
				season: 2026,
				players: [{ player: "z" }, { player: "a" }],
			},
			{
				position: start + 2,
				type: "players.retired",
				season: 2026,
				players: [],
			},
		];
		const store = openCareer(path);
		try {
			store.save(record(facts));
		} finally {
			store.close();
		}
		const moves = projections(path).moves;
		expect(moves.slice(-3)).toMatchObject([
			{
				position: start,
				person: "first",
				post: { role: "assistantCoach" },
				coach: "second",
			},
			{ position: start + 1, person: "z", kind: "player" },
			{ position: start + 1, person: "a", kind: "player" },
		]);
		edit(path, "UPDATE projections_meta SET version = 4");
		expect(projections(path).moves).toEqual(moves);
	});

	it("carries the club's own head coach across a reopen to the change of club (P7)", () => {
		const path = save(file(), []);
		const start = log.length;
		const staff = { analysts: [], positionalCoaches: {} };
		const facts: Fact[] = [
			{
				position: start,
				type: "staff.assigned",
				team: "forge",
				post: { role: "headCoach" },
				person: null,
				before: { ...staff, headCoach: "ana" },
				after: staff,
			},
			{
				position: start + 1,
				type: "career.offerAccepted",
				offerId: "o1",
				from: "forge",
				to: "shoal",
			},
		];
		for (const fact of facts) {
			const store = openCareer(path);
			try {
				store.save(record([fact]));
			} finally {
				store.close();
			}
		}
		const rows = projections(path);
		expect(rows.moves.at(-1)).toMatchObject({
			position: start + 1,
			person: "ana",
			to: "forge",
			coach: "ana",
		});
		edit(path, "UPDATE projections_meta SET version = 5");
		expect(projections(path)).toEqual(rows);
	});

	it("resumes across the last game, its series and the final standings (P8)", () => {
		const types = log.map((f) => f.type);
		const lastGame = types.lastIndexOf("match.ended");
		const lastSeries = types.lastIndexOf("competition.seriesRecorded");
		expect(lastSeries).toBeGreaterThan(lastGame);
		expect(
			projections(save(file(), [lastGame + 1, lastSeries + 1], [true, true])),
		).toEqual(folded());
	});

	it("do not depend on the batch: the club survives a cut right after career.created", () => {
		const cut = log.findIndex(({ type }) => type === "season.created");
		expect(projections(save(file(), [cut], [true]))).toEqual(folded());
	});

	it("are rebuilt from the facts on opening a career saved without them", () => {
		const path = save(file(), [10, 200, 1000]);
		const facts = storedFacts(path);
		const drops = peek(path, projectionTables)
			.map((table) => `DROP TABLE ${table};`)
			.join("");
		edit(path, drops);
		expect(peek(path, projectionTables)).toEqual([]);

		expect(projections(path)).toEqual(folded());
		expect(storedFacts(path)).toEqual(facts);
	});
});

describe("projection tables apart from the facts (R2)", () => {
	it("keeps them in tables of their own", () => {
		expect(peek(save(file(), []), projectionTables)).toEqual([
			"projections_head_to_head",
			"projections_honours",
			"projections_mail",
			"projections_managers",
			"projections_meta",
			"projections_moves",
			"projections_placings",
			"projections_players",
			"projections_ranking_series",
			"projections_ranking_weeks",
			"projections_rosters",
			"projections_teams",
			"projections_titles",
			"projections_trajectory",
			"projections_weeks",
		]);
	});

	it("rebuilds them on open when any one of them is missing (#1835)", () => {
		const path = save(file(), []);
		for (const table of peek(path, projectionTables)) {
			edit(path, `DROP TABLE ${table};`);
			expect(projections(path), table).toEqual(folded());
		}
	});

	it("rebuilds them on open when another version of the fold made them", () => {
		const path = save(file(), [50]);
		edit(
			path,
			`UPDATE projections_meta SET version = version + 1;
			DELETE FROM projections_honours;
			DELETE FROM projections_trajectory;
			UPDATE projections_players SET games = 0;`,
		);
		expect(projections(path)).toEqual(folded());
	});

	// #1837: a rebuild read every fact of the career at once. It folds them a
	// batch at a time, all in one transaction, and gives the same tables.
	it("rebuilds them reading a batch of facts at a time, with the same rows", async () => {
		const path = save(file(), []);
		const tables = () =>
			peek(path, (db) =>
				projectionTables(db).map((name) => ({
					name,
					// The context as a value: the order of its keys says nothing.
					rows: db
						.prepare(`SELECT * FROM ${name}`)
						.all()
						.map(({ context, ...row }) =>
							typeof context === "string"
								? { ...row, context: JSON.parse(context) }
								: row,
						),
				})),
			);
		const whole = tables();
		const projected = new Set<string>(PROJECTED_FACTS);
		const total = log.filter(({ type }) => projected.has(type)).length;
		const { all } = StatementSync.prototype;
		const read: number[] = [];
		vi.spyOn(StatementSync.prototype, "all").mockImplementation(function (
			this: StatementSync,
			...args: Parameters<typeof all>
		) {
			const rows = all.apply(this, args);
			if (this.sourceSQL.includes("FROM facts")) read.push(rows.length);
			return rows;
		});
		try {
			await fc.assert(
				fc.property(fc.integer({ min: 1, max: total + 1 }), (batch) => {
					edit(path, "UPDATE projections_meta SET version = 0");
					read.length = 0;
					const db = new DatabaseSync(path);
					try {
						syncProjections(db, batch);
					} finally {
						db.close();
					}
					expect(Math.max(...read)).toBeLessThanOrEqual(batch);
					expect(read.reduce((sum, rows) => sum + rows, 0)).toBe(total);
					expect(tables()).toEqual(whole);
				}),
				{ numRuns: 10, examples: [[total], [total + 1], [7]] },
			);
		} finally {
			vi.restoreAllMocks();
		}
	}, 60_000);

	it("leaves the old tables if a rebuild fails after its first batch", () => {
		const path = save(file(), []);
		edit(path, "UPDATE projections_meta SET version = 0");
		const last = log.map(({ type }) => type).lastIndexOf("match.ended");
		edit(path, `UPDATE facts SET fact = '{' WHERE position = ${last}`);
		const broken = readFileSync(path);
		const db = new DatabaseSync(path);
		try {
			expect(() => syncProjections(db, 10)).toThrow(CareerUnreadable);
		} finally {
			db.close();
		}
		expect(readFileSync(path).equals(broken)).toBe(true);
	});

	// J5: the tables of version 3 had no competition, role or team rows.
	it("rebuilds the tables of version 3 on open, with the team table", () => {
		const path = save(file(), [50]);
		edit(
			path,
			`UPDATE projections_meta SET version = 3;
			DROP TABLE projections_teams;
			DROP TABLE projections_players;
			CREATE TABLE projections_players (year INTEGER, player TEXT, champion TEXT, games INTEGER);`,
		);
		expect(projections(path)).toEqual(folded());
		expect(
			peek(path, (db) =>
				db.prepare("SELECT version FROM projections_meta").get(),
			),
		).toEqual({ version: 10 });
	});

	// #1733 shipped version 5 with the ranking and none of the history (#1716).
	it("rebuilds the tables of version 5 on open, with the history, and saves on", () => {
		const cut = log.map(({ type }) => type).lastIndexOf("match.ended");
		const path = join(dir(), "v5.sqlite");
		createCareer(path, {
			meta,
			content,
			record: record(log.slice(0, cut)),
		}).close();
		edit(
			path,
			`UPDATE projections_meta SET version = 5,
				context = json_remove(context, '$.candidates', '$.pending.games');
			DROP TABLE projections_moves;
			DROP TABLE projections_placings;
			DROP TABLE projections_rosters;
			DROP TABLE projections_honours;
			CREATE TABLE projections_honours (
				year INTEGER NOT NULL, competition TEXT NOT NULL, team TEXT NOT NULL,
				PRIMARY KEY (year, competition)
			) STRICT;`,
		);
		const store = openCareer(path);
		try {
			store.save(record(log.slice(cut)));
		} finally {
			store.close();
		}
		const rows = projections(path);
		expect(rows).toEqual(folded());
		expect(
			peek(path, (db) =>
				db.prepare("SELECT version FROM projections_meta").get(),
			),
		).toEqual({ version: 10 });
		for (const key of ["placings", "rosters", "rankingWeeks"] as const)
			expect(rows[key].length).toBeGreaterThan(0);
	});
});

describe("the columns of the projections", () => {
	// The tables are a cache: changing a column without raising the version
	// leaves old files with the old columns. When this fails, raise
	// PROJECTIONS_VERSION and pin the new columns and version here.
	it("are the ones of version 10", () => {
		const path = save(file(), [50]);
		const columns = (table: string) =>
			peek(path, (db) =>
				db
					.prepare(`SELECT name FROM pragma_table_info('${table}')`)
					.all()
					.map((row) => row.name),
			);
		expect({
			version: peek(path, (db) =>
				db.prepare("SELECT version FROM projections_meta").get(),
			),
			honours: columns("projections_honours"),
			players: columns("projections_players"),
			teams: columns("projections_teams"),
			titles: columns("projections_titles"),
			rosters: columns("projections_rosters"),
			placings: columns("projections_placings"),
			managers: columns("projections_managers"),
			series: columns("projections_ranking_series"),
			weeks: columns("projections_ranking_weeks"),
			newsWeeks: columns("projections_weeks"),
			mail: columns("projections_mail"),
		}).toEqual({
			version: { version: 10 },
			newsWeeks: ["year", "week", "position"],
			mail: ["id", "position", "row"],
			honours: ["year", "competition", "team", "position", "mvp"],
			titles: [
				"year",
				"competition",
				"split",
				"stage",
				"team",
				"position",
				"day",
				"runner_up",
				"score",
				"mvp",
			],
			rosters: [
				"year",
				"competition",
				"team",
				"player",
				"role",
				"split",
				"games",
				"wins",
				"best",
				"rating",
				"kills",
				"deaths",
				"assists",
			],
			placings: ["year", "competition", "stage", "team", "rank", "position"],
			managers: ["seq", "row"],
			series: [
				"year",
				"position",
				"team",
				"week",
				"opponent",
				"competition",
				"stage",
				"wins",
				"losses",
				"before",
				"expected",
				"k",
				"m",
				"change",
			],
			weeks: ["year", "week", "team", "points", "place"],
			players: [
				"year",
				"competition",
				"player",
				"role",
				"champion",
				...PLAYER_SUMS,
				"participation",
				"rating",
			],
			teams: ["year", "competition", "team", ...TEAM_SUMS],
		});
	});
});

it("P5 applies preseason once across a reopen and a two-season export/import", async () => {
	const match = shortLeague(4);
	const game = careerCore({
		fictional: () => ({
			match,
			content: packagedDraftContent,
			version: CONTENT_VERSION,
		}),
	});
	const first = [
		...game.send("career.create", {
			team: "forge",
			content: "fictional",
			seed: 7,
		}),
		...playToTheEnd(game, "forge"),
	] as Fact[];
	const teams = [...(game.season()?.season?.graph.teams.values() ?? [])];
	const careers = careerLibrary(join(dir(), "careers"));
	const firstPath = join(dir(), "careers", "first.sqlite");
	const original = careers.create("first", {
		label,
		meta,
		content: careerContent(game.session().state),
		record: record(first),
	});
	let last: Projections["rankingWeeks"];
	try {
		last = peek(firstPath, readProjections).rankingWeeks.slice(-teams.length);
		original.save(record(game.send("career.nextSeason", {}) as Fact[]));
	} finally {
		original.close();
	}
	const expected = preseasonRanking(
		teams,
		new Map(last.map((r) => [r.team, r.points])),
	);
	expect(expected.some((r) => r.before !== r.points)).toBe(true);
	const reopened = careers.open("first");
	let rows: Projections;
	try {
		reopened.save(record(playToTheEnd(game, "forge") as Fact[]));
		rows = peek(firstPath, readProjections);
	} finally {
		reopened.close();
	}
	for (const { team, points } of expected) {
		const opening = rows.rankingSeries.find(
			(r) => r.year !== last[0]?.year && r.team === team,
		);
		expect(opening?.before).toBe(points);
	}
	const file = join(dir(), "two.rlcareer");
	await careers.export("first", file);
	await careers.import("copy", file);
	const copy = careers.open("copy");
	try {
		expect(
			peek(join(dir(), "careers", "copy.sqlite"), readProjections),
		).toEqual(rows);
	} finally {
		copy.close();
	}
}, 60_000);

describe("projections of a copy of the career (#859)", () => {
	it("are in the copy, the same as in the career", async () => {
		const path = save(file(), [100]);
		const copy = file();
		await snapshotTo(path, copy);
		expect(peek(copy, projectionTables)).toEqual(peek(path, projectionTables));
		expect(projections(copy)).toEqual(folded());
	});
});

describe("queries that read only their rows (#1166)", () => {
	/** Replaces `table` with one row of NULLs, which a read that parses it refuses. */
	const unconstrained = (path: string, table: string) => {
		edit(
			path,
			`CREATE TABLE ${table}_bad AS SELECT * FROM ${table} WHERE 0;
			DROP TABLE ${table}; ALTER TABLE ${table}_bad RENAME TO ${table};
			INSERT INTO ${table} DEFAULT VALUES;`,
		);
	};

	it("headToHead gives the pair's row, as the full read does, in either order", () => {
		const path = save(file(), [100]);
		const expected = folded().headToHead;
		const store = openCareer(path);
		try {
			for (const row of expected) {
				const [a, b] = row.teams;
				expect(store.headToHead(row.year, a, b)).toEqual(row);
				expect(store.headToHead(row.year, b, a)).toEqual(row);
			}
			expect(store.headToHead(1900, "nobody", "else")).toBeUndefined();
		} finally {
			store.close();
		}
	});

	it("returns one row per player and champion across seasons", () => {
		const path = save(file(), [100]);
		const db = new DatabaseSync(path);
		try {
			db.exec(`CREATE TEMP TABLE extra AS SELECT * FROM projections_players
				ORDER BY year, competition, player, role, champion LIMIT 1;
				UPDATE extra SET year = 2100;
				INSERT INTO projections_players SELECT * FROM extra`);
		} finally {
			db.close();
		}
		const first = folded().players[0];
		if (!first) throw new Error("Missing player");
		const { player, champion } = first;
		const store = openCareer(path);
		try {
			const rows = store.playerStats([player]);
			const pair = rows.filter((row) => row.champion === champion);
			expect(pair).toHaveLength(1);
			expect(pair[0]).toEqual({
				player,
				champion,
				games: first.games * 2,
				wins: first.wins * 2,
			});
		} finally {
			store.close();
		}
	});

	it("playerStats gives totals for only the players asked (J6)", () => {
		const path = save(file(), [100]);
		const all = folded().players;
		const names = [...new Set(all.map(({ player }) => player))];
		const some = names.slice(0, 2);
		expect(some.length).toBe(2);
		const store = openCareer(path);
		try {
			const rows = store.playerStats(some);
			const selected = all.filter(({ player }) => some.includes(player));
			expect(rows).toHaveLength(
				new Set(selected.map((p) => JSON.stringify([p.player, p.champion])))
					.size,
			);
			expect(new Set(rows.map(({ player }) => player))).toEqual(new Set(some));
			for (const row of rows) {
				const pair = selected.filter(
					(p) => p.player === row.player && p.champion === row.champion,
				);
				expect(row.games).toBe(pair.reduce((n, p) => n + p.games, 0));
				expect(row.wins).toBe(pair.reduce((n, p) => n + p.wins, 0));
			}
			expect(store.playerStats([])).toEqual([]);
			expect(store.playerStats(["nobody"])).toEqual([]);
		} finally {
			store.close();
		}
	});

	it("recordRows gives every row of the competitions a player played (plan 27, H4)", () => {
		const path = save(file(), [100]);
		const all = folded();
		const player = all.rosters[0]?.player ?? "";
		const played = new Set(
			all.rosters
				.filter((row) => row.player === player)
				.map(({ year, competition }) => `${year} ${competition}`),
		);
		const own = <T extends { year: number; competition: string }>(
			rows: readonly T[],
		) => rows.filter((r) => played.has(`${r.year} ${r.competition}`));
		unconstrained(path, "projections_head_to_head");
		unconstrained(path, "projections_trajectory");
		const store = openCareer(path);
		try {
			const rows = store.recordRows(player);
			expect(rows.honours).toEqual(own(all.honours));
			expect(rows.placings).toEqual(own(all.placings));
			expect(rows.rosters).toEqual(withoutSplits(own(all.rosters)));
			expect(rows.teams).toEqual(
				own(all.teams).map(({ year, competition, team, games }) => ({
					year,
					competition,
					team,
					games,
				})),
			);
			// The champions of a player and role are added up.
			const sums = ["games", "rating", "kills", "deaths", "assists"] as const;
			const lines = new Map<string, Record<string, unknown>>();
			for (const row of own(all.players)) {
				const { year, competition, player, role } = row;
				const key = JSON.stringify([year, competition, player, role]);
				const line = lines.get(key) ?? { year, competition, player, role };
				for (const sum of sums)
					line[sum] = Number(line[sum] ?? 0) + (row[sum] ?? 0);
				lines.set(key, line);
			}
			expect(rows.players).toHaveLength(lines.size);
			expect(rows.players).toEqual(expect.arrayContaining([...lines.values()]));
			// Somebody played two champions, so adding up is not reading.
			expect(lines.size).toBeLessThan(own(all.players).length);
			expect(store.recordRows("nobody")).toEqual({
				honours: [],
				placings: [],
				rosters: [],
				players: [],
				teams: [],
			});
		} finally {
			store.close();
		}
	});

	it("keeps recent and full records separate until a new award arrives", () => {
		const path = file();
		const store = createCareer(path, {
			meta,
			content,
			record: record(log.slice(0, 100)),
		});
		try {
			const year = folded().honours[0]?.year ?? 0;
			const recent = () => store.recordRows(undefined, year);
			const before = recent();
			const all = store.recordRows();
			store.save(record(log.slice(100)));
			const full = store.recordRows();
			expect(full.honours.length).toBeGreaterThan(all.honours.length);
			expect(recent().honours.length).toBeGreaterThan(before.honours.length);
			expect(recent()).toEqual(full);
			const empty = store.recordRows(undefined, year + 1);
			for (const rows of Object.values(empty)) expect(rows.length).toBe(0);
			expect(store.recordRows()).toBe(full);
			expect(recent()).toEqual(full);
			expect(recent()).toBe(recent());
			// The same rows whether they come from the file or from all of them.
			const reopened = openCareer(path);
			try {
				expect(reopened.recordRows(undefined, year)).toEqual(recent());
			} finally {
				reopened.close();
			}
		} finally {
			store.close();
		}
	});

	it("recordRows without a player gives those of everyone, with one read of each table (plan 30, D4)", () => {
		const path = save(file(), [100]);
		const all = folded();
		const store = openCareer(path);
		const prepare = vi.spyOn(DatabaseSync.prototype, "prepare");
		try {
			const rows = store.recordRows();
			expect(prepare).toHaveBeenCalledTimes(5);
			expect(rows.honours).toEqual(all.honours);
			expect(rows.placings).toEqual(all.placings);
			expect(rows.rosters).toEqual(withoutSplits(all.rosters));
			expect(rows.teams).toHaveLength(all.teams.length);
			const player = all.rosters[0]?.player ?? "";
			const lines = (from: typeof rows) =>
				from.players.filter((row) => row.player === player);
			expect(lines(rows)).toEqual(lines(store.recordRows(player)));
			expect(lines(rows)).not.toEqual([]);
			// Kept until another competition ends (#2020).
			prepare.mockClear();
			expect(store.recordRows()).toBe(rows);
			expect(prepare).not.toHaveBeenCalled();
		} finally {
			prepare.mockRestore();
			store.close();
		}
	});

	it("historyRows reads the rows of a year, a club or a player, and no other (plan 27, H4)", () => {
		const path = save(file(), [100]);
		const all = folded();
		const [title] = all.titles;
		if (!title?.runnerUp) throw new Error("no final");
		const { year, team, runnerUp } = title;
		const player =
			all.rosters.find((row) => row.team === team)?.player ?? "nobody";
		// Another year, which nobody asks about, that cannot be read.
		edit(
			path,
			`INSERT INTO projections_honours VALUES (${year - 1},'bad','x',0,'{');
			INSERT INTO projections_titles
				VALUES (${year - 1},'bad','','s','x',0,0,NULL,NULL,'{');
			INSERT INTO projections_placings VALUES (${year - 1},'bad','s','x',1,0);
			INSERT INTO projections_rosters
				VALUES (${year - 1},'bad','x','x','mid','',1,1,1,1,1,1,1);`,
		);
		const store = openCareer(path);
		try {
			const byYear = store.historyRows({ year });
			expect(byYear.titles).toEqual(all.titles);
			expect(byYear.honours).toEqual(all.honours);
			expect(byYear.placings).toEqual(all.placings);
			expect(byYear.rosters).toEqual(all.rosters);
			expect(store.historyRows({ year: year + 1 })).toEqual({
				titles: [],
				honours: [],
				placings: [],
				rosters: [],
				moves: [],
			});

			const byTeam = store.historyRows({ team: runnerUp });
			expect(byTeam.titles).toEqual(
				all.titles.filter(
					(r) => r.team === runnerUp || r.runnerUp === runnerUp,
				),
			);
			expect(byTeam.titles).toContainEqual(title);
			expect(byTeam.rosters).toEqual(
				all.rosters.filter((row) => row.team === runnerUp),
			);
			const entered = new Set(
				all.placings
					.filter((row) => row.team === runnerUp)
					.map(({ competition }) => competition),
			);
			expect(byTeam.placings).toEqual(
				all.placings.filter(({ competition }) => entered.has(competition)),
			);

			const byPlayer = store.historyRows({ player, club: team });
			const played = new Set(
				all.rosters
					.filter((row) => row.player === player)
					.map(({ competition }) => competition),
			);
			for (const key of ["titles", "honours", "placings", "rosters"] as const)
				expect<readonly { competition: string }[]>(byPlayer[key], key).toEqual(
					all[key].filter(({ competition }) => played.has(competition)),
				);
		} finally {
			store.close();
		}
	});

	it("finalSeries gives the last series of a stage, in play or closed (#1595)", () => {
		const path = save(file(), []);
		const record = (day: number) =>
			JSON.stringify({ id: "x", day, games: [{ winner: "a", lines: [] }] });
		const id = (stage: string, match: string) =>
			JSON.stringify(["cup", stage, match]);
		const insert = (key: string, day: number) =>
			edit(
				path,
				`INSERT INTO series (id, record) VALUES ('${key}', '${record(day)}')`,
			);
		insert(id("final", "z"), 1);
		insert(id("final", "a"), 2);
		insert(id("final-2", "a"), 3);
		insert(`2025:${id("final", "b")}`, 4);
		const store = openCareer(path);
		try {
			const last = (year?: number) =>
				store.finalSeries({ competition: "cup", stage: "final" }, year);
			expect(last()).toEqual({
				series: id("final", "a"),
				games: [[]],
			});
			expect(last(2025)?.series).toBe(id("final", "b"));
			expect(last(2024)).toBeUndefined();
		} finally {
			store.close();
		}
	});

	it("trajectoryRows gives the trajectory and honours, as the full read does", () => {
		const path = save(file(), [100]);
		const { trajectory, honours } = folded();
		const store = openCareer(path);
		try {
			expect(store.trajectoryRows()).toEqual({ trajectory, honours });
		} finally {
			store.close();
		}
	});

	it("managerRows gives who held each club and how the clubs asked did (#1762)", () => {
		const path = save(file(), [100]);
		const { managers, placings, honours } = folded();
		unconstrained(path, "projections_players");
		unconstrained(path, "projections_trajectory");
		const store = openCareer(path);
		try {
			expect(store.managers()).toEqual(managers);
			const rows = store.managerRows("manager-1", "shoal");
			expect(rows).toMatchObject({ managers, honours });
			const own = placings.filter(({ team }) => team === "shoal");
			expect(own.length).toBeGreaterThan(0);
			expect(rows.placings).toEqual(
				own.sort((a, b) => a.position - b.position),
			);
			expect(store.managerRows("manager-1", null).placings).toEqual([]);
		} finally {
			store.close();
		}
	});

	it("headToHead does not read the player or trajectory tables", () => {
		const path = save(file(), [100]);
		const row = folded().headToHead[0];
		if (!row) throw new Error("no head-to-head");
		unconstrained(path, "projections_players");
		unconstrained(path, "projections_trajectory");
		const store = openCareer(path);
		try {
			const [a, b] = row.teams;
			expect(store.headToHead(row.year, a, b)).toEqual(row);
		} finally {
			store.close();
		}
	});

	it("playerStats does not read the head-to-head, honours or trajectory tables", () => {
		const path = save(file(), [100]);
		const [first] = folded().players;
		if (!first) throw new Error("no players");
		for (const table of [
			"projections_head_to_head",
			"projections_honours",
			"projections_mail",
			"projections_trajectory",
			"projections_weeks",
		])
			unconstrained(path, table);
		const store = openCareer(path);
		try {
			expect(store.playerStats([first.player]).length).toBeGreaterThan(0);
		} finally {
			store.close();
		}
	});

	it("trajectoryRows does not read the player or head-to-head tables", () => {
		const path = save(file(), [100]);
		unconstrained(path, "projections_players");
		unconstrained(path, "projections_head_to_head");
		const store = openCareer(path);
		try {
			expect(store.trajectoryRows().trajectory.length).toBeGreaterThan(0);
		} finally {
			store.close();
		}
	});
});
