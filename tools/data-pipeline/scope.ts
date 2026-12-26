export interface LeagueScope {
	id: string;
	name: string;
	/** Main tournaments of the snapshot season, found by `season.ts`. */
	pages: readonly string[];
	/**
	 * Tournaments of the season before. Present only while the league has few
	 * games this season (see `mixLeagueGames`); they feed the attributes only.
	 */
	previousPages?: readonly string[];
}

/** Seasons before the snapshot season that feed the career history. */
export const historySpan = 7;

/** The six leagues of the snapshot, with their Leaguepedia `League` name. */
export const leagues = [
	{ id: "LCK", name: "LoL Champions Korea" },
	{ id: "LPL", name: "Tencent LoL Pro League" },
	{ id: "LEC", name: "LoL EMEA Championship" },
	{ id: "LCP", name: "League of Legends Championship Pacific" },
	{ id: "LCS", name: "League of Legends Championship Series" },
	{ id: "CBLOL", name: "Circuit Brazilian League of Legends" },
] as const;

export type TopLeagueId = (typeof leagues)[number]["id"];

export interface SecondDivision {
	/** Leaguepedia short name (`Leagues.League_Short`). */
	id: string;
	/** Leaguepedia `League` of its tournaments. */
	name: string;
	/** Top league of its region (plan 53, §4.1). */
	top: TopLeagueId;
	/** Leaguepedia files its splits as unofficial, but it is the league (DU1). */
	unofficial?: true;
}

/**
 * The second divisions of plan 53, found by year with `TournamentLevel =
 * Secondary`. Their snapshots go to `second-divisions/`: only the pipeline
 * reads them, never the app or the calibration (D13).
 */
export const secondDivisions: readonly SecondDivision[] = [
	{ id: "LCK CL", name: "LCK Challengers League", top: "LCK" },
	// The LDL ended in 2025; it stays listed and is skipped while it has no season.
	{ id: "LDL", name: "LoL Development League", top: "LPL" },
	{ id: "LFL", name: "La Ligue Française", top: "LEC" },
	{ id: "LES", name: "Liga Española de League of Legends", top: "LEC" },
	{
		id: "PRM",
		name: "Prime League Pro Division",
		top: "LEC",
		unofficial: true,
	},
	{ id: "TCL", name: "Turkish Championship League", top: "LEC" },
	{ id: "NACL", name: "North American Challengers League", top: "LCS" },
	{ id: "LRN", name: "Liga Regional Norte", top: "LCS" },
	{ id: "CD", name: "Circuito Desafiante", top: "CBLOL" },
	{ id: "LRS", name: "Liga Regional Sur", top: "CBLOL" },
	{ id: "VCS", name: "Vietnam Championship Series", top: "LCP" },
	{ id: "LJL", name: "LoL Japan League", top: "LCP" },
	{ id: "PCS", name: "Pacific Championship Series", top: "LCP" },
];

/** Folder of the second-division snapshots, inside the content folder. */
export const secondDivisionDir = "second-divisions";

/** Staff sources of the second divisions, next to `staff-roles.json`. */
export const secondDivisionStaffFile = "second-division-staff-roles.json";

/** File of a league snapshot: `lck.json`, `lck-cl.json`. */
export const snapshotFile = (league: string) =>
	`${league.toLowerCase().replaceAll(" ", "-")}.json`;

export const dataDragonVersion = "16.23.1";
export const dataDragonUrl = `https://ddragon.leagueoflegends.com/cdn/${dataDragonVersion}/data/en_US/champion.json`;

/** Main leagues, as they were called each year (LTA, PCS, VCS and LJL included). */
export const domesticLeagues = [
	"LoL Champions Korea",
	"Tencent LoL Pro League",
	"LoL EMEA Championship",
	"League of Legends Championship Series",
	"Circuit Brazilian League of Legends",
	"League of Legends Championship Pacific",
	"Pacific Championship Series",
	"Vietnam Championship Series",
	"LoL Japan League",
	"League of Legends Championship of The Americas",
	"League of Legends Championship of The Americas North",
	"League of Legends Championship of The Americas South",
] as const;
export const internationalLeagues = [
	"World Championship",
	"Mid-Season Invitational",
	"First Stand",
] as const;
export const notFinal = /Regional Finals|Play-?In|Qualif/i;
/** A title counts: not a qualifier, a play-in nor `Road to MSI`. */
export const isTitlePage = (page: string) =>
	!notFinal.test(page) && !/Road to/i.test(page);

/** Games in main leagues that make a season one as a starter (plan 16, §5). */
export const starterGames = 20;

// Leaguepedia files regional and play-in pages under the same league.
const worldsMain =
	/^(?:Season [1-3]|\d{4}(?: Season)?) World Championship(?:\/Main Event)?$/i;

export function isInternational(league: string, page: string) {
	return league === "World Championship"
		? worldsMain.test(page)
		: internationalLeagues.some((name) => name === league);
}
