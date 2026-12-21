import { join } from "node:path";
import { expect, it } from "vitest";
import { openCareer, SCHEMA_VERSION } from "../index";
import { peek, tempDir, writeFrozen } from "./toy";

// The core supplies missing managers (#1758) and personalities (#1614) on
// read. Only the schema advances, so older builds refuse newer files.

const dir = tempDir();

const read = (path: string) =>
	peek(path, (db) => ({
		state: db.prepare("SELECT state FROM state").get()?.state,
		content: db.prepare("SELECT json FROM content").get()?.json,
		facts: db.prepare("SELECT * FROM facts ORDER BY position").all(),
		schema: db.prepare("SELECT schema_version FROM meta").get()?.schema_version,
	}));

it.each([15, 16])(
	"opens v%i at this schema with its state, content and facts as they were",
	(version) => {
		const path = writeFrozen(
			join(dir(), "career.sqlite"),
			`schema-v${version}.sql`,
		);
		const before = read(path);
		expect(before.schema).toBe(version);
		if (version === 15)
			expect(JSON.parse(String(before.state))).not.toHaveProperty("managers");
		const { players } = JSON.parse(String(before.content)).content;
		expect(players.length).toBeGreaterThan(0);
		for (const player of players)
			expect(player).not.toHaveProperty("personality");
		openCareer(path).close();
		expect(SCHEMA_VERSION).toBeGreaterThan(version);
		expect(read(path)).toEqual({ ...before, schema: SCHEMA_VERSION });
	},
);
