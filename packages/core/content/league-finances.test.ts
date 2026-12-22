import { leagueFinances as schema } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { LEAGUE_FINANCES, leagueFinances } from "./league-finances";
import { LEAGUE_RULES } from "./league-rules";
import secondDivision from "./real/second-division-teams.json";
import topTeams from "./real/teams.json";

// Plan 30 §3 (#1609): the club income of each league. Whether it pays the
// squads is in `market/opening-wages.test.ts`.

const leagueTeams = (league: string) =>
	[...topTeams, ...secondDivision].filter((team) => team.league === league);

it("every league with rules has its finances, all marked as estimated", () => {
	expect(LEAGUE_FINANCES.map(({ league }) => league)).toEqual(
		LEAGUE_RULES.map(({ league }) => league),
	);
	for (const row of LEAGUE_FINANCES) {
		expect(schema.parse(row)).toEqual(row);
		expect(row.estimated).toEqual(
			row.league === "rift-league"
				? []
				: Object.keys(row).filter(
						(key) => key !== "league" && key !== "estimated",
					),
		);
		expect(row.transferShare + row.wageShare).toBeLessThan(10_000);
	}
	expect(() => leagueFinances("LDL")).toThrow(RangeError);
});

it("there are tariffs for every seed, and a better seed never earns less", () => {
	for (const { league, bySeed } of LEAGUE_FINANCES) {
		expect(bySeed.length).toBeGreaterThanOrEqual(leagueTeams(league).length);
		for (const [index, row] of bySeed.entries()) {
			const better = bySeed[index - 1] ?? row;
			expect(better.sponsorship).toBeGreaterThanOrEqual(row.sponsorship);
			expect(better.fans).toBeGreaterThanOrEqual(row.fans);
		}
	}
});

it("second divisions earn by what their league pays, not by one club's squad", () => {
	const commercial = (league: string) => {
		const seeds = leagueFinances(league).bySeed.map(
			({ sponsorship, fans }) => sponsorship + fans,
		);
		// They are not played, so no seed is worth more than another.
		expect(new Set(seeds).size, league).toBe(1);
		return seeds[0];
	};
	for (const league of ["LES", "PRM", "TCL", "NACL", "LRN"])
		expect(commercial(league), league).toBe(commercial("LFL"));
	for (const league of ["VCS", "LJL", "PCS", "LRS"])
		expect(commercial(league), league).toBe(commercial("CD"));
	expect(commercial("LFL")).toBeGreaterThan(commercial("CD") ?? 0);
});
