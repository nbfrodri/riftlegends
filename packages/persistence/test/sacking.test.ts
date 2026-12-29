import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { MIGRATIONS, openCareer, SCHEMA_VERSION } from "../index";
import { tempDir } from "./toy";

// Plan 14 §6, I6: a career saved before the sacking option opens with it off
// and not yet chosen, by a numbered migration that does not touch its facts.

const dir = tempDir();

const open = () => {
	const path = join(dir(), "v5.sqlite");
	const db = new DatabaseSync(path);
	db.exec(
		readFileSync(
			join(import.meta.dirname, "fixtures", "schema-v5.sql"),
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
		return { state: JSON.parse(state), raw: state, facts, schema };
	} finally {
		db.close();
	}
};

describe("a saved career of schema v5 (I6)", () => {
	it("opens with the option off and not chosen, and keeps its facts", () => {
		const path = open();
		const before = read(path);
		expect(before.state).not.toHaveProperty("sacking");
		openCareer(path).close();
		const after = read(path);
		expect(after.schema).toBe(SCHEMA_VERSION);
		expect(after.state).toEqual({
			...before.state,
			sacking: false,
			sackingChosen: false,
			// And the later v7, v14 and v15 migrations, which this build also
			// applies (#1098, #1101, #1438).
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

	it("leaves a state that already has the option as it is", () => {
		const migrate = MIGRATIONS[4]?.state;
		const state = JSON.stringify({
			id: "c",
			sacking: true,
			sackingChosen: true,
		});
		expect(migrate?.(state)).toBe(state);
	});
});
