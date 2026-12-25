import { expect, it } from "vitest";
import { LEAGUE_RULES } from "./league-rules";
import { loadRealContent } from "./real";
import { leagueOfCountry } from "./region-countries";

it("S6: knows the region of every packaged player's country", () => {
	const { players } = loadRealContent().draft;
	const codes = players.flatMap(({ nationality }) => nationality ?? []);
	const unknown = codes.filter((code) => !leagueOfCountry(code));
	expect(codes.length).toBeGreaterThan(300);
	expect(unknown).toEqual([]);
});

it.each([
	["AR", ["LCS", "CBLOL"]],
	["MX", ["LCS", "CBLOL"]],
	["KR", ["LCK"]],
	["TR", ["LEC"]],
	["VN", ["LCP"]],
	["BR", ["CBLOL"]],
	["US", ["LCS"]],
])("S6: %s is at home in %j", (code, tops) => {
	const home = LEAGUE_RULES.filter(({ residentFrom }) =>
		residentFrom.some((league) => league === leagueOfCountry(code)),
	).map(({ league }) => String(league));
	expect(
		["LCK", "LPL", "LEC", "LCS", "LCP", "CBLOL"].filter((top) =>
			home.includes(top),
		),
	).toEqual(tops);
});
