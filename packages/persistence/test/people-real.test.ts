import { careerPeople, outsideTopLeagues } from "@rift-legends/contracts";
import { loadRealCareerContent } from "@rift-legends/core";
import * as fc from "fast-check";
import { expect, it } from "vitest";
import frozen from "../frozen-people.json";
import { withPeople } from "../people";

// Plan 53, C11 (#1800): the copy of a real career saved before the people
// outside its top leagues gets them as the content contract takes them.

it("a real content copy gets its people, and nothing else changes", () => {
	const { people: _, ...copy } = loadRealCareerContent();
	const { people, ...rest } = JSON.parse(withPeople(JSON.stringify(copy)));
	expect(rest).toEqual(JSON.parse(JSON.stringify(copy)));
	const migrated = careerPeople.parse(people);
	expect(migrated.legends.length).toBeGreaterThan(0);
	expect(outsideTopLeagues(migrated, copy)).toBe(true);
});

const ids = (rows: readonly { readonly id: string }[]) =>
	rows.map(({ id }) => id);
const named = (names: readonly string[]) => names.map((id) => ({ id }));

it("whoever a copy has in its clubs is not outside them too", async () => {
	const { secondDivisions, legends, freeAgents } = frozen;
	const [first] = secondDivisions.academies;
	if (!first) throw new Error("no academies");
	const some = (rows: readonly { readonly id: string }[]) =>
		fc.subarray(ids(rows), { maxLength: 12 });
	await fc.assert(
		fc.property(
			some(secondDivisions.teams.filter(({ id }) => id !== first.academy)),
			some([...secondDivisions.players, ...legends, ...freeAgents]),
			some(secondDivisions.staff),
			(teams, players, staff) => {
				const copy = {
					content: { players: named(players) },
					match: {
						players: [],
						teams: named([first.club, ...teams]),
						staff: named(staff),
					},
				};
				const { people } = JSON.parse(withPeople(JSON.stringify(copy)));
				expect(outsideTopLeagues(people, copy)).toBe(true);
				const { secondDivisions: second } = people;
				const clubs = new Set(ids(second.teams));
				for (const { team } of [...second.players, ...second.staff])
					expect(clubs).toContain(team);
				expect(clubs.size).toBe(secondDivisions.teams.length - teams.length);
			},
		),
		{ numRuns: 20 },
	);
});
