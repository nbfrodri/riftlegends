import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { MIGRATIONS, openCareer, SCHEMA_VERSION } from "../index";
import { tempDir } from "./toy";

// Plan 14 §6, D7, D8 and D10: a career saved before the board kept its history
// and its sacking opens with an empty history and nobody sacked, by a numbered
// migration that does not touch its facts.

const dir = tempDir();

const open = () => {
	const path = join(dir(), "v6.sqlite");
	const db = new DatabaseSync(path);
	db.exec(
		readFileSync(
			join(import.meta.dirname, "fixtures", "schema-v6.sql"),
			"utf8",
		),
	);
	db.close();
	return path;
};

const read = (path: string) => {
	const db = new DatabaseSync(path);
	try {
		const { state } = db.prepare("SELECT state FROM state").get() as {
			state: string;
		};
		const facts = db
			.prepare("SELECT position, type, fact FROM facts ORDER BY position")
			.all();
		const { schema_version: schema } = db
			.prepare("SELECT schema_version FROM meta")
			.get() as { schema_version: number };
		return { state: JSON.parse(state), facts, schema };
	} finally {
		db.close();
	}
};

describe("a saved career of schema v6", () => {
	it("opens with no history and nobody sacked, and keeps its facts", () => {
		const path = open();
		const before = read(path);
		expect(before.state).not.toHaveProperty("history");
		openCareer(path).close();
		const after = read(path);
		expect(after.schema).toBe(SCHEMA_VERSION);
		expect(after.state).toEqual({
			...before.state,
			history: [],
			sacked: null,
			offers: [],
			records: [],
			staffPositions: {},
			// v29 (#1433).
			seed: 5,
			development: [],
		});
		expect(after.facts).toEqual(before.facts);
	});

	it("does nothing the second time", () => {
		const path = open();
		openCareer(path).close();
		const once = read(path);
		openCareer(path).close();
		expect(read(path)).toEqual(once);
	});

	it("leaves a state that has them as it is", () => {
		const migrate = MIGRATIONS[5]?.state;
		const state = JSON.stringify({
			id: "c",
			history: [{ season: 1, objectives: [] }],
			sacked: { season: 2, reason: "grave" },
		});
		expect(migrate?.(state)).toBe(state);
	});
});
