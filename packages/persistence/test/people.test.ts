import { join } from "node:path";
import { careerPeople } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { openCareer } from "../index";
import { withEmptyPeople } from "../people";
import { peek, tempDir, writeFrozen } from "./toy";

// Plan 53, C11 (#1800): a career saved before the people outside the top
// leagues goes on without them. Its content copy says so with empty lists.

const EMPTY = {
	secondDivisions: { teams: [], players: [], staff: [], academies: [] },
	legends: [],
	freeAgents: [],
};

describe("the people of a content copy (C11)", () => {
	const copy = JSON.stringify({
		content: { players: [{ id: "Faker" }] },
		match: { teams: [{ id: "T1" }] },
		version: 7,
	});

	it("are empty lists, and nothing else changes", () => {
		const { people, ...rest } = JSON.parse(withEmptyPeople(copy));
		expect(rest).toEqual(JSON.parse(copy));
		expect(people).toEqual(EMPTY);
		expect(careerPeople.parse(people)).toEqual(EMPTY);
	});

	it("are not touched in a copy that has them", () => {
		const own = JSON.stringify({
			...JSON.parse(copy),
			people: { ...EMPTY, legends: [{ id: "Uzi" }] },
		});
		expect(withEmptyPeople(own)).toBe(own);
	});

	it("are not added to what is not a content copy", () => {
		const toy = '{"teams":[{"id":"t1","name":"Forge"}],"season":2026}';
		expect(withEmptyPeople(toy)).toBe(toy);
	});
});

const dir = tempDir();

it.each(["schema-v2.sql", "schema-v15.sql", "schema-v30.sql"])(
	"%s opens with nobody outside its clubs",
	(name) => {
		const path = writeFrozen(join(dir(), "career.sqlite"), name);
		openCareer(path).close();
		const content = peek(path, (db) =>
			db.prepare("SELECT json FROM content").get(),
		);
		expect(JSON.parse(String(content?.json)).people).toEqual(EMPTY);
	},
);
