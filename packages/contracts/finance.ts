import { z } from "zod";
import { competitionId, playerId, staffId } from "./ids";
import { ROLES } from "./roles";

/** Annual salaries, buyouts and league limits in whole US dollars. */
export const money = z.int().nonnegative();
export type Money = z.output<typeof money>;

function contractTerms(currentSeason: number) {
	return {
		salary: money,
		untilSeason: z.int().positive().min(currentSeason),
		buyout: money.exactOptional(),
		estimated: z.array(z.enum(["salary", "untilSeason", "buyout"])),
	};
}

export function playerContract(currentSeason: number) {
	return z.strictObject({ player: playerId, ...contractTerms(currentSeason) });
}

export function staffContract(currentSeason: number) {
	return z.strictObject({ staff: staffId, ...contractTerms(currentSeason) });
}

export type PlayerContract = z.output<ReturnType<typeof playerContract>>;
export type StaffContract = z.output<ReturnType<typeof staffContract>>;

export const leagueRules = z
	.strictObject({
		league: competitionId,
		minimumSalary: money,
		salaryCap: money.exactOptional(),
		minRosterSize: z.int().min(ROLES.length),
		maxRosterSize: z.int().positive(),
		importSlots: z.int().nonnegative(),
		rosterLockDays: z.int().nonnegative().default(3),
		estimated: z.array(
			z.enum([
				"minimumSalary",
				"salaryCap",
				"minRosterSize",
				"maxRosterSize",
				"importSlots",
			]),
		),
	})
	.refine((rules) => rules.minRosterSize <= rules.maxRosterSize, {
		path: ["maxRosterSize"],
	})
	.refine((rules) => rules.importSlots <= rules.maxRosterSize, {
		path: ["importSlots"],
	});

export type LeagueRules = z.output<typeof leagueRules>;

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
