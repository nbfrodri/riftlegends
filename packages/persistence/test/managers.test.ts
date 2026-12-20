import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { openCareer, SCHEMA_VERSION } from "../index";
import { peek, tempDir, writeFrozen } from "./toy";

// The v16 migration (plan 52, #1758): the state of this build has the AI
// managers, which the core generates from the career's seed when it reads a
// career saved without them. The file only moves to the new schema, so an
// older build refuses it as too new instead of reading it as damaged.

const dir = tempDir();
const fixture = () =>
	writeFrozen(join(dir(), "career.sqlite"), "schema-v15.sql");

const read = (path: string) =>
	peek(path, (db) => ({
		state: db.prepare("SELECT state FROM state").get()?.state,
		content: db.prepare("SELECT json FROM content").get()?.json,
		facts: db.prepare("SELECT * FROM facts ORDER BY position").all(),
		schema: db.prepare("SELECT schema_version FROM meta").get()
			?.schema_version,
	}));

describe("a saved career of schema v15", () => {
	it("opens at this schema with its state, content and facts as they were", () => {
		const path = fixture();
		const before = read(path);
		expect(JSON.parse(String(before.state))).not.toHaveProperty("managers");
		openCareer(path).close();
		expect(read(path)).toEqual({ ...before, schema: SCHEMA_VERSION });
	});
});
