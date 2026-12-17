import { matchContent } from "@rift-legends/contracts";
import { loadRealCareerContent } from "@rift-legends/core";
import { describe, expect, it } from "vitest";
import { withStaff } from "../staff";
import frozen from "../staff-v15.json";

// Plan 29, M1 (#1438): the copy of a real career saved before the staff gets
// the staff of every team it has, as the content contract takes it.

describe("a real content copy without staff", () => {
	it("gets the staff of each of its teams, as the content takes it", () => {
		const { match, ...rest } = loadRealCareerContent();
		const { staff: _, ...withoutStaff } = match;
		const migrated = JSON.parse(
			withStaff(JSON.stringify({ ...rest, match: withoutStaff })),
		);
		const parsed = matchContent.parse(migrated.match);
		const teams = new Set(match.teams.map(({ id }) => id));
		expect(parsed.staff).toEqual(frozen.filter(({ team }) => teams.has(team)));
		// Every team of the frozen staff is a team of the real set.
		expect(frozen.every(({ team }) => teams.has(team))).toBe(true);
	});
});
