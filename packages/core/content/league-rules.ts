import { type LeagueRules, leagueRules, ROLES } from "@rift-legends/contracts";
import { z } from "zod";

// Provisional game estimates until #1609. Space for the largest packaged
// squad (19), with at least one starter per role. Plan 30 M1 names the LCK cap.
const estimates = {
	minimumSalary: 20_000,
	minRosterSize: ROLES.length,
	maxRosterSize: 20,
	importSlots: 2,
	estimated: ["minimumSalary", "minRosterSize", "maxRosterSize", "importSlots"],
};

const uncappedLeagues = [
	"CBLOL",
	"LCP",
	"LCS",
	"LEC",
	"LPL",
	"CD",
	"LCK CL",
	"LES",
	"LFL",
	"LJL",
	"LRN",
	"LRS",
	"NACL",
	"PCS",
	"PRM",
	"TCL",
	"VCS",
];

export const LEAGUE_RULES: readonly LeagueRules[] = z.array(leagueRules).parse([
	...uncappedLeagues.map((league) => ({ league, ...estimates })),
	{
		league: "LCK",
		...estimates,
		salaryCap: 4_500_000,
		estimated: [...estimates.estimated, "salaryCap"],
	},
	{ league: "rift-league", ...estimates, estimated: [] },
]);
