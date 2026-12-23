import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openSession, type Session } from "@rift-legends/core";
import { describe, expect, it } from "vitest";
import {
	createCareer,
	openCareer,
	persistCommand,
	recordOf,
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

	it("loads the rows of the closed season too, for the host to check them", () => {
		closeSeason().close();
		const reopened = openCareer(file());
		const loaded = reopened.load();
		reopened.close();
		expect(loaded.series).toEqual(storedSeries());
	});

	// #1835: the rows left look like a shorter career; the facts tell where it
	// started, so the host knows one is lost.
	it("loads the year of the first season its facts created", () => {
		const firstSeason = () => {
			const reopened = openCareer(file());
			try {
				return reopened.load().firstSeason;
			} finally {
				reopened.close();
			}
		};
		closeSeason().close();
		expect(firstSeason()).toBeUndefined();
		const db = new DatabaseSync(file());
		// The toy has no seasons: two of its facts stand for theirs.
		for (const [position, year] of [2026, 2027].entries())
			db.prepare(
				"UPDATE facts SET type = 'season.created', fact = json_set(fact, '$.type', 'season.created', '$.year', ?) WHERE position = ?",
			).run(year, position);
		db.close();
		expect(firstSeason()).toBe(2026);
	});

	it("moves nothing in a command that does not close a season", () => {
		const { store, session } = start();
		persistCommand(store, toy.handle, session, add(session, 2), withSeries);
		store.close();
		expect(storedSeries().map(({ id }) => id)).toEqual(["day-1", "day-2"]);
	});

	describe("the closed seasons a check accepted (#1966)", () => {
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
				"UPDATE projections_checked SET version = version - 1",
			],
			[
				"a digest that is not one",
				"UPDATE projections_checked SET digest = 'x'",
			],
		])("are checked again after %s", (_case, sql) => {
			closeSeason().close();
			checkedSeasons({ accept: true });
			edit(sql);
			expect(checkedSeasons({ accept: true })).toEqual([]);
			expect(checkedSeasons()).toEqual([2026]);
		});

		it("leave only the season in play to check", () => {
			closeSeason().close();
			checkedSeasons({ accept: true });
			const store = openCareer(file());
			const { series } = store.load();
			store.close();
			expect(series).toEqual([{ id: "day-1", record: '{"season":2027}' }]);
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
