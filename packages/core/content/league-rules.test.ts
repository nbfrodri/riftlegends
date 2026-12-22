import { leagueRules } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { LEAGUE_RULES } from "./league-rules";
import secondDivision from "./real/second-division-teams.json";
import teams from "./real/teams.json";

const rulesOf = (league: string) => {
	const rules = LEAGUE_RULES.find((row) => row.league === league);
	if (!rules) throw new Error(league);
	return rules;
};

it("C2: covers every packaged league once, with a valid row", () => {
	const leagues = new Set(
		[...teams, ...secondDivision].map(({ league }) => league),
	);
	expect(LEAGUE_RULES.map((row) => row.league).sort()).toEqual(
		[...leagues, "rift-league"].sort(),
	);
	for (const row of LEAGUE_RULES) {
		expect(leagueRules.parse(row)).toEqual(row);
		expect(row.rosterLockDays).toBe(3);
	}
});

it("C3: only the published figures go without the estimated mark", () => {
	const figures = [
		"minimumSalary",
		"minRosterSize",
		"maxRosterSize",
		"importSlots",
		"residentFrom",
	];
	const published: Record<string, string[]> = {
		LCK: ["minimumSalary"],
		LEC: ["minimumSalary", "minRosterSize", "importSlots"],
		LCS: ["importSlots"],
		CBLOL: ["importSlots"],
		"rift-league": figures,
	};
	for (const { league, salaryCap, estimated } of LEAGUE_RULES) {
		const known = published[league] ?? [];
		const expected = figures.filter((figure) => !known.includes(figure));
		if (salaryCap !== undefined) expected.push("salaryCap");
		expect([...estimated].sort(), league).toEqual(expected.sort());
	}
});

it("only the LCK and its second division have a salary cap", () => {
	expect(
		LEAGUE_RULES.filter(({ salaryCap }) => salaryCap !== undefined).map(
			({ league }) => league,
		),
	).toEqual(["LCK", "LCK CL"]);
});

it("a second division asks for a quarter of its top league (plan 53)", () => {
	for (const [second, top] of [
		["LCK CL", "LCK"],
		["LFL", "LEC"],
		["NACL", "LCS"],
		["CD", "CBLOL"],
		["VCS", "LCP"],
	] as const) {
		expect(rulesOf(second).minimumSalary * 4).toBe(rulesOf(top).minimumSalary);
	}
	expect((rulesOf("LCK CL").salaryCap ?? 0) * 4).toBe(rulesOf("LCK").salaryCap);
});

it("a league's own players and those of its second divisions are residents", () => {
	for (const { league, residentFrom } of LEAGUE_RULES)
		expect(residentFrom).toContain(league);
	expect(rulesOf("LEC").residentFrom).toEqual(
		expect.arrayContaining(["LFL", "LES", "PRM", "TCL"]),
	);
	expect(rulesOf("LFL").residentFrom).toContain("LEC");
	expect(rulesOf("LEC").residentFrom).not.toContain("LCK");
	// Latin American players are residents in both American leagues.
	for (const league of ["LCS", "CBLOL"])
		expect(rulesOf(league).residentFrom).toEqual(
			expect.arrayContaining(["LRN", "LRS"]),
		);
});
