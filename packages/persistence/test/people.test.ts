import { describe, expect, it } from "vitest";
import frozen from "../frozen-people.json";
import { withPeople } from "../people";

// Plan 53, C11 (#1800): a real career saved before the second divisions, the
// legends and the real free agents gets them in its content copy.

const { secondDivisions } = frozen;
const [ACADEMY] = secondDivisions.academies;
if (!ACADEMY) throw new Error("no academies");

/** A content copy with these clubs, and nobody in them. */
const copyOf = (teams: readonly string[]) =>
	JSON.stringify({
		content: { players: [] },
		match: { players: [], teams: teams.map((id) => ({ id })), staff: [] },
		version: 7,
	});

describe("the people of a content copy", () => {
	it("are everybody when none of them is in its clubs", () => {
		const copy = copyOf([ACADEMY.club]);
		const { people, ...rest } = JSON.parse(withPeople(copy));
		expect(rest).toEqual(JSON.parse(copy));
		expect(people).toEqual({
			...frozen,
			secondDivisions: { ...secondDivisions, academies: [ACADEMY] },
		});
	});

	it("are not added to a copy that has them, nor to one without their clubs", () => {
		const migrated = withPeople(copyOf([ACADEMY.club]));
		expect(withPeople(migrated)).toBe(migrated);
		const fictional = copyOf(["forge", "tide"]);
		expect(withPeople(fictional)).toBe(fictional);
		const toy = '{"teams":[{"id":"t1","name":"Forge"}],"season":2026}';
		expect(withPeople(toy)).toBe(toy);
	});
});
