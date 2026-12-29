import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, StatementSync } from "node:sqlite";
import { CLOSED_SEASON_CHECK } from "@rift-legends/contracts";
import { openSession, type Session, SIM_VERSION } from "@rift-legends/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	createCareer,
	openCareer,
	persistCommand,
	recordOf,
	SCHEMA_VERSION,
	type Snapshot,
} from "../index";
import { add, meta, peek, snapshot, type Toy, tempDir, toy } from "./toy";

// Plan 13, P5 (#727): the series records live in their own table, one row per
// series, written in the transaction of the command that played them.

const dir = tempDir();
const file = () => join(dir(), "career.sqlite");

/** One series row per day the toy has played since the previous save. */
const withSeries: Snapshot<Toy> = (state, previous) => {
	const from = (previous?.day ?? 0) + 1;
	return {
		...snapshot(state),
		series: Array.from({ length: state.day - from + 1 }, (_, n) => ({
			id: `day-${from + n}`,
			record: JSON.stringify({ day: from + n, total: state.total }),
		})),
	};
};

function start() {
	const fresh: Session<Toy> = openSession(1, { total: 0, day: 0 });
	const { session } = toy.handle(fresh, add(fresh, 1));
	const store = createCareer(file(), {
		meta,
		content: "{}",
		record: recordOf(session, withSeries, fresh.state),
	});
	return { store, session };
}

/** The ids of the series rows SQLite hands over one at a time from here on. */
function rowsRead() {
	let ids: unknown[] = [];
	const { iterate } = StatementSync.prototype;
	vi.spyOn(StatementSync.prototype, "iterate").mockImplementation(function* (
		this: StatementSync,
		...args: Parameters<typeof iterate>
	) {
		for (const row of iterate.apply(this, args)) {
			ids.push(row.id);
			yield row;
		}
		return undefined;
	});
	return {
		rows: () => ids,
		clear: () => {
			ids = [];
		},
	};
}

const storedSeries = () =>
	peek(file(), (db) =>
		db.prepare("SELECT id, record FROM series ORDER BY id").all(),
	);

describe("series table", () => {
	it("writes the rows of each command with it and loads them all back", () => {
		let { store, session } = start();
		for (const n of [2, 3]) {
			({ session } = persistCommand(
				store,
				toy.handle,
				session,
				add(session, n),
				withSeries,
			));
		}
		store.close();
		const reopened = openCareer(file());
		const loaded = reopened.load();
		reopened.close();
		expect(loaded.series).toEqual([
			{ id: "day-1", record: '{"day":1,"total":1}' },
			{ id: "day-2", record: '{"day":2,"total":3}' },
			{ id: "day-3", record: '{"day":3,"total":6}' },
		]);
	});

	it("writes no row of a command that fails", () => {
		const { store, session } = start();
		const before = storedSeries();
		const other = new DatabaseSync(file());
		other.exec(`CREATE TRIGGER fail BEFORE UPDATE ON state
			BEGIN SELECT RAISE(ABORT, 'disk full'); END`);
		other.close();
		expect(() =>
			persistCommand(store, toy.handle, session, add(session, 2), withSeries),
		).toThrow(/disk full/);
		store.close();
		expect(before).toHaveLength(1);
		expect(storedSeries()).toEqual(before);
	});

	it("replaces the row of a series saved again", () => {
		const { store, session } = start();
		store.save({
			...recordOf(
				toy.handle(session, add(session, 4)).session,
				snapshot,
				session.state,
			),
			series: [{ id: "day-1", record: "{}" }],
		});
		store.close();
		expect(storedSeries()).toEqual([{ id: "day-1", record: "{}" }]);
	});
});

// #1429: a second season repeats the series ids of the first. The command that
// closes a season moves the rows it holds under that season's year, so the new
// season's rows never replace them and a load reads only the season in play.
describe("series rows of a closed season", () => {
	/** Plays days 2 and 3, then closes 2026 with a new season's first row. */
	function closeSeason() {
		let { store, session } = start();
		({ session } = persistCommand(
			store,
			toy.handle,
			session,
			add(session, 2),
			withSeries,
		));
		const next = toy.handle(session, add(session, 3)).session;
		store.save({
			...recordOf(next, snapshot, session.state),
			closedSeason: 2026,
			series: [{ id: "day-1", record: '{"season":2027}' }],
		});
		return store;
	}

	it("keeps every row of the closed season under its year", () => {
		closeSeason().close();
		expect(storedSeries()).toEqual([
			{ id: "2026:day-1", record: '{"day":1,"total":1}' },
			{ id: "2026:day-2", record: '{"day":2,"total":3}' },
			{ id: "day-1", record: '{"season":2027}' },
		]);
	});

	it("loads the rows of the closed season apart, for the host to check them", () => {
		closeSeason().close();
		const reopened = openCareer(file());
		const { series, closedSeries } = reopened.load();
		const closed = [...closedSeries];
		reopened.close();
		expect(series).toEqual([{ id: "day-1", record: '{"season":2027}' }]);
		expect([...closed, ...series]).toEqual(storedSeries());
	});

	// #1837: a career of many seasons is never whole in memory to be checked.
	it("reads the rows of closed seasons one at a time, as they are asked for", () => {
		closeSeason().close();
		const read = rowsRead();
		const reopened = openCareer(file());
		const { closedSeries } = reopened.load();
		read.clear();
		const rows = closedSeries[Symbol.iterator]();
		expect(read.rows()).toEqual([]);
		rows.next();
		expect(read.rows()).toEqual(["2026:day-1"]);
		rows.next();
		expect(read.rows()).toEqual(["2026:day-1", "2026:day-2"]);
		rows.return?.();
		vi.restoreAllMocks();
		reopened.close();
	});

	// #1835: the rows left look like a shorter career; the facts tell where it
	// started, so the host knows one is lost.
	it("loads the year and the seed of the first season its facts created", () => {
		const firstSeason = () => {
			const reopened = openCareer(file());
			try {
				const { firstSeason: year, careerSeed } = reopened.load();
				return { year, careerSeed };
			} finally {
				reopened.close();
			}
		};
		closeSeason().close();
		expect(firstSeason()).toEqual({});
		const db = new DatabaseSync(file());
		// The toy has no seasons: two of its facts stand for theirs.
		for (const [position, year] of [2026, 2027].entries())
			db.prepare(
				"UPDATE facts SET type = 'season.created', fact = json_set(fact, '$.type', 'season.created', '$.year', ?, '$.seed', ?) WHERE position = ?",
			).run(year, 5 + position, position);
		db.close();
		expect(firstSeason()).toEqual({ year: 2026, careerSeed: 5 });
	});

	it("moves nothing in a command that does not close a season", () => {
		const { store, session } = start();
		persistCommand(store, toy.handle, session, add(session, 2), withSeries);
		store.close();
		expect(storedSeries().map(({ id }) => id)).toEqual(["day-1", "day-2"]);
	});

	describe("the closed seasons a check accepted (#1966)", () => {
		const VERSION = `${CLOSED_SEASON_CHECK}.${SCHEMA_VERSION}.${SIM_VERSION}`;
		const CACHE =
			"DROP TABLE projections_checked; CREATE TABLE projections_checked";
		const ROW = `'${VERSION}' AS version, 'x' AS digest`;
		const edit = (sql: string) => {
			const db = new DatabaseSync(file());
			db.exec(sql);
			db.close();
		};
		/** The checked seasons a new load tells, accepting the career or not. */
		const checkedSeasons = ({ accept = false } = {}) => {
			const store = openCareer(file());
			try {
				const { checkedSeasons } = store.load();
				if (accept) store.rememberChecked();
				return [...checkedSeasons];
			} finally {
				store.close();
			}
		};

		it("are told by the next load, once the check is remembered", () => {
			closeSeason().close();
			expect(checkedSeasons()).toEqual([]);
			expect(checkedSeasons({ accept: true })).toEqual([]);
			expect(checkedSeasons()).toEqual([2026]);
		});

		it.each([
			[
				"a changed record",
				"UPDATE series SET record = '{\"day\":9}' WHERE id = '2026:day-1'",
			],
			["a lost row", "DELETE FROM series WHERE id = '2026:day-2'"],
			["an added row", "INSERT INTO series VALUES ('2026:day-3', '{}')"],
			[
				"a renamed row",
				"UPDATE series SET id = '2026:day-7' WHERE id = '2026:day-2'",
			],
			[
				"another version of the check",
				"UPDATE projections_checked SET version = 'other'",
			],
			[
				"a digest that is not one",
				"UPDATE projections_checked SET digest = 'x'",
			],
			["a cache with other columns", `${CACHE} (year INTEGER)`],
			["a cache with a text year", `${CACHE} AS SELECT 'x' AS year, ${ROW}`],
			[
				"a cache without digests",
				`${CACHE} AS SELECT 2026 AS year, ${ROW}; UPDATE projections_checked SET digest = NULL`,
			],
		])("are checked again after %s", (_case, sql) => {
			closeSeason().close();
			checkedSeasons({ accept: true });
			edit(sql);
			expect(checkedSeasons({ accept: true })).toEqual([]);
			expect(checkedSeasons()).toEqual([2026]);
		});

		it("depend on the check, the schema and the rules of the build", () => {
			closeSeason().close();
			checkedSeasons({ accept: true });
			const versions = peek(file(), (db) =>
				db.prepare("SELECT version FROM projections_checked").all(),
			);
			expect(versions).toEqual([{ version: VERSION }]);
		});

		describe("when SQLite fails", () => {
			const failure = (errcode: number) =>
				Object.assign(new Error("sqlite"), {
					code: "ERR_SQLITE_ERROR",
					errcode,
				});
			afterEach(() => vi.restoreAllMocks());

			it.each([
				["a full disk", 13],
				["a read-only file", 8],
				["a lock", 5],
			])("are not remembered on %s, and the career goes on", (_case, code) => {
				closeSeason().close();
				vi.spyOn(console, "error").mockReturnValue();
				const { exec } = DatabaseSync.prototype;
				vi.spyOn(DatabaseSync.prototype, "exec").mockImplementation(function (
					this: DatabaseSync,
					sql,
				) {
					if (sql.includes("projections_checked")) throw failure(code);
					return exec.call(this, sql);
				});
				const store = openCareer(file());
				store.load();
				store.rememberChecked();
				const { position } = store.load();
				expect(position).toBeGreaterThan(0);
				store.close();
				vi.restoreAllMocks();
				expect(checkedSeasons()).toEqual([]);
			});

			it("are not remembered over an index of that name", () => {
				closeSeason().close();
				vi.spyOn(console, "error").mockReturnValue();
				edit("CREATE INDEX projections_checked ON series (record)");
				expect(checkedSeasons({ accept: true })).toEqual([]);
				expect(checkedSeasons({ accept: true })).toEqual([]);
			});

			it("still tell a disk that fails to read them", () => {
				closeSeason().close();
				checkedSeasons({ accept: true });
				const { prepare } = DatabaseSync.prototype;
				vi.spyOn(DatabaseSync.prototype, "prepare").mockImplementation(
					function (this: DatabaseSync, sql) {
						if (sql.includes("FROM projections_checked")) throw failure(10);
						return prepare.call(this, sql);
					},
				);
				expect(() => checkedSeasons()).toThrow("sqlite");
			});
		});

		it("leave only the season in play to check", () => {
			closeSeason().close();
			checkedSeasons({ accept: true });
			const store = openCareer(file());
			const { series, closedSeries } = store.load();
			const closed = [...closedSeries];
			store.close();
			expect(series).toEqual([{ id: "day-1", record: '{"season":2027}' }]);
			expect(closed).toEqual([]);
		});

		it("never include the season in play", () => {
			start().store.close();
			checkedSeasons({ accept: true });
			expect(checkedSeasons()).toEqual([]);
		});

		it("are remembered once: another open writes nothing", () => {
			closeSeason().close();
			checkedSeasons({ accept: true });
			const before = readFileSync(file());
			checkedSeasons({ accept: true });
			expect(readFileSync(file()).equals(before)).toBe(true);
		});
	});
});
