import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
	createCareer,
	MIGRATIONS,
	openCareer,
	recordOf,
	SCHEMA_VERSION,
} from "../index";
import { emit, firstCareer, label, peek, snapshot, tempDir, toy } from "./toy";

// Plan 14 §6, C1 and R1 (#1101): a career saved before the offers opens with
// none open and no closed season for the reputation, by a numbered migration
// that does not touch its facts.

const dir = tempDir();

const open = () => {
	const path = join(dir(), "v13.sqlite");
	const db = new DatabaseSync(path);
	db.exec(
		readFileSync(
			join(import.meta.dirname, "fixtures", "schema-v13.sql"),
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

describe("a saved career of schema v13", () => {
	it("opens with no offers and no closed season, and keeps its facts", () => {
		const path = open();
		const before = read(path);
		expect(before.state).not.toHaveProperty("offers");
		openCareer(path).close();
		const after = read(path);
		expect(after.schema).toBe(SCHEMA_VERSION);
		// And the later v15 migration, which this build also applies (#1438).
		expect(after.state).toEqual({
			...before.state,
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
		const migrate = MIGRATIONS[12]?.state;
		const state = JSON.stringify({
			id: "c",
			offers: [{ offerId: "o", team: "t", expires: 3, kind: "preseason" }],
			records: [],
		});
		expect(migrate?.(state)).toBe(state);
		expect(migrate?.("")).toBe("");
	});
});

describe("a change of club (#1101)", () => {
	it("is the club the career manager lists from then on", () => {
		const path = join(dir(), "club.sqlite");
		const { session, career } = firstCareer();
		const store = createCareer(path, {
			...career,
			label: { ...label, lastOpened: "2026-12-16T00:00:00.000Z" },
		});
		const moved = toy.handle(
			session,
			emit(session, [
				{ type: "career.offerAccepted", offerId: "o", from: "t1", to: "t2" },
			]),
		);
		store.save(recordOf(moved.session, snapshot));
		store.close();
		expect(
			peek(path, (db) => db.prepare("SELECT team FROM meta").get()),
		).toEqual({ team: "t2" });
	});
});
