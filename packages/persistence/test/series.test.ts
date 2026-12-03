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
