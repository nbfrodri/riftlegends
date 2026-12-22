import { MARKET_VALUE } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { exhibitionSeason } from "../competition/exhibition";
import secondDivisions from "../content/real/second-division-teams.json";
import teams from "../content/real/teams.json";
import { leagueFactor } from "./factors";

// Plan 30 §8.2 (#1678): the league factor is what each league pays, a fixed
// number per league. A league without one is an error, never a full factor.

const leaguesOf = (rows: readonly { readonly league: string }[]) => [
	...new Set(rows.map(({ league }) => league)),
];
const FICTIONAL = "rift-league";

describe("the market factor of a league", () => {
	it("covers every packaged league and no other", () => {
		const fictional = exhibitionSeason({ content: "fictional" }).teams;
		expect(new Set(fictional.map(({ competition }) => competition))).toEqual(
			new Set([FICTIONAL]),
		);
		expect(Object.keys(MARKET_VALUE.league).sort()).toEqual(
			[...leaguesOf(teams), ...leaguesOf(secondDivisions), FICTIONAL].sort(),
		);
	});

	it("rejects a league without a factor", () => {
		for (const league of ["LDL", "worlds", "", "constructor"]) {
			expect(() => leagueFactor(league), league).toThrow(RangeError);
		}
	});

	it("follows what each league pays", () => {
		const factors = ["LCK", "LPL", "LEC", "LCS", "LCP", "CBLOL"].map(
			leagueFactor,
		);
		expect(factors).toEqual([10_000, 10_000, 9000, 9000, 6000, 6000]);
		expect(leagueFactor(FICTIONAL)).toBe(10_000);
	});

	it("pays a second division a quarter of its top league", () => {
		expect(leagueFactor("LCK CL")).toBe(2500);
		for (const league of ["LFL", "LES", "PRM", "TCL", "NACL", "LRN"])
			expect(leagueFactor(league), league).toBe(2250);
		for (const league of ["CD", "LRS", "VCS", "LJL", "PCS"])
			expect(leagueFactor(league), league).toBe(1500);
	});

	it("marks as estimated every real league without published wages", () => {
		const published = Object.entries(MARKET_VALUE.league)
			.filter(([, { estimated }]) => !estimated)
			.map(([league]) => league);
		expect(published.sort()).toEqual(["LCS", "LEC", FICTIONAL]);
	});
});
