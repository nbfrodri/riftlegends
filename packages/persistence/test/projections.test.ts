import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { type Fact, type Projections, projectFacts } from "@rift-legends/core";
import fc from "fast-check";
import { beforeAll, describe, expect, it } from "vitest";
import { careerCore, playToTheEnd } from "../../core/career/career.fixtures";
import { type CommandRecord, createCareer, openCareer } from "../index";
import { content, meta, peek, storedFacts, tempDir } from "./toy";

// Plan 13, R1 and R2 (#731) with a real SQLite file: the projections that
// each save adds to are the ones a fold of every fact gives, after any
// number of reopens; their tables can be dropped and are rebuilt on open.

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
	return {
		honours: [...rows.honours].sort(
			by(({ year, competition }) => `${year} ${competition}`),
		),
		players: [...rows.players].sort(
			by(({ year, player, champion }) => `${year} ${player} ${champion}`),
		),
		headToHead: [...rows.headToHead].sort(
			by(({ year, teams }) => `${year} ${teams.join(" ")}`),
		),
		trajectory: rows.trajectory,
	};
}

/** What the career's projections read, opening its file. */
const projections = (path: string) => {
	const store = openCareer(path);
	try {
		return store.projections();
	} finally {
		store.close();
	}
};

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
	it("add up to one fold of every fact, whatever the commands and reopens", () => {
		const expected = folded();
		expect(expected.honours.length).toBeGreaterThan(0);
		expect(expected.players.length).toBeGreaterThan(0);
		expect(expected.headToHead.length).toBeGreaterThan(0);
		expect(expected.trajectory.length).toBeGreaterThan(0);
		fc.assert(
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
			"projections_meta",
			"projections_players",
			"projections_trajectory",
		]);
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
});

describe("projections of a copy of the career (#859)", () => {
	it("are in the copy, the same as in the career", async () => {
		const path = save(file(), [100]);
		const copy = file();
		const store = openCareer(path);
		await store.copy(copy);
		store.close();
		expect(peek(copy, projectionTables)).toEqual(peek(path, projectionTables));
		expect(projections(copy)).toEqual(folded());
	});
});
