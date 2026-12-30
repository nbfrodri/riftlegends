import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { MIGRATIONS, openCareer } from "../index";
import { withEmptyPeople } from "../people";
import { withPatchGold } from "../rules";
import { peek, tempDir, writeFrozen } from "./toy";

// Plan 16, E16 (#1433): a career saved before the years of its players gets
// the seed it was created with and nobody a year older, without new facts.

const dir = tempDir();
const V29 = MIGRATIONS[27]?.sql ?? "";

const read = (path: string) =>
	peek(path, (db) => ({
		state: String(db.prepare("SELECT state FROM state").get()?.state),
		content: db.prepare("SELECT json FROM content").get()?.json,
		facts: db.prepare("SELECT * FROM facts ORDER BY position").all(),
		series: db.prepare("SELECT * FROM series").all(),
	}));

const run = (path: string, sql: string) => {
	const db = new DatabaseSync(path);
	db.exec(sql);
	db.close();
};

describe("a career of schema v28", () => {
	const frozen = () => writeFrozen(join(dir(), "c.sqlite"), "schema-v28.sql");

	it("gets its seed and nobody a year older, and keeps the rest", () => {
		const path = frozen();
		const before = read(path);
		openCareer(path).close();
		const { seed } = JSON.parse(String(before.facts[0]?.fact));
		const after = read(path);
		expect(JSON.parse(after.state)).toEqual({
			...JSON.parse(before.state),
			seed,
			development: [],
		});
		// Its rules get the gold of v30 (#1301), and its copy the empty
		// lists of v31 (#1800).
		expect({ ...after, state: before.state }).toEqual({
			...before,
			content: withEmptyPeople(withPatchGold(String(before.content))),
		});
	});

	it("is the same after migrating it twice", () => {
		const path = frozen();
		run(path, V29);
		const once = read(path);
		run(path, V29);
		expect(read(path)).toEqual(once);
	});

	it("never loses the years a state already has", () => {
		const path = frozen();
		run(
			path,
			`UPDATE state SET state = json_set(state, '$.seed', 6, '$.development', json('[1]'))`,
		);
		const before = read(path);
		run(path, V29);
		expect(read(path)).toEqual(before);
	});
});
