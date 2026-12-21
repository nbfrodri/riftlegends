import { leagueRules } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { LEAGUE_RULES } from "./league-rules";
import secondDivision from "./real/second-division-teams.json";
import teams from "./real/teams.json";

it("C2: covers every packaged league once and marks the real estimates", () => {
	const leagues = new Set(
		[...teams, ...secondDivision].map(({ league }) => league),
	);
	expect(LEAGUE_RULES.map((row) => row.league).sort()).toEqual(
		[...leagues, "rift-league"].sort(),
	);
	for (const row of LEAGUE_RULES) {
		expect(leagueRules.parse(row)).toEqual(row);
		expect(row.rosterLockDays).toBe(3);
		if (row.league === "rift-league") {
			expect(row.salaryCap).toBeUndefined();
		} else {
			expect(row.estimated).toEqual(
				expect.arrayContaining([
					"minimumSalary",
					"minRosterSize",
					"maxRosterSize",
					"importSlots",
				]),
			);
			if (row.league === "LCK") {
				expect(row.salaryCap).toBeGreaterThan(0);
				expect(row.estimated).toContain("salaryCap");
			}
		}
	}
});
