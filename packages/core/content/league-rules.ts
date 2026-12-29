import { type LeagueRules, leagueRules, ROLES } from "@rift-legends/contracts";
import { z } from "zod";

// Plan 30 §3 (#1609): sources and conversions of each figure in that section.
// Whatever is not published is an estimate and says so in `estimated`.

type Figure = LeagueRules["estimated"][number];

interface TopLeague {
	/** Of a player: staff have none. */
	readonly minimumSalary: number;
	readonly salaryCap?: number;
	readonly seconds: readonly string[];
	/** Second divisions of another league whose players are residents too. */
	readonly alsoResident?: readonly string[];
	readonly published?: readonly Figure[];
}

const TOP_LEAGUES: Readonly<Record<string, TopLeague>> = {
	// 60 million won, which the league only asks for five of the players. It
	// does not publish its cap: this one leaves the most expensive squad of the
	// content room to renew.
	LCK: {
		minimumSalary: 42_000,
		salaryCap: 8_500_000,
		seconds: ["LCK CL"],
	},
	LPL: { minimumSalary: 33_000, seconds: [] },
	// 60,000 euros, which the league only asks for those who play 18 matches.
	LEC: {
		minimumSalary: 67_600,
		seconds: ["LFL", "LES", "PRM", "TCL"],
		published: ["minRosterSize", "importSlots"],
	},
	LCS: {
		minimumSalary: 75_000,
		seconds: ["NACL", "LRN"],
		alsoResident: ["LRS"],
		published: ["importSlots"],
	},
	LCP: { minimumSalary: 20_000, seconds: ["VCS", "LJL", "PCS"] },
	CBLOL: {
		minimumSalary: 20_000,
		seconds: ["CD", "LRS"],
		alsoResident: ["LRN"],
		published: ["importSlots"],
	},
};

/** A second division asks for a quarter of its top league (plan 53 §4.4). */
const SECOND_DIVISION_PARTS = 4;

const common = {
	minRosterSize: ROLES.length,
	/** Room for the largest packaged squad, of 19. */
	maxRosterSize: 20,
	/** Riot's limit between regions; they count the five starters (plan 17). */
	importSlots: 2,
};

function rulesOf(
	league: string,
	{
		minimumSalary,
		salaryCap,
		residentFrom,
		published,
	}: {
		minimumSalary: number;
		salaryCap: number | undefined;
		residentFrom: readonly string[];
		published: readonly Figure[];
	},
) {
	const rules = {
		...common,
		minimumSalary,
		...(salaryCap === undefined ? {} : { salaryCap }),
		residentFrom,
	};
	const estimated = Object.keys(rules).filter(
		(figure) => !published.some((known) => known === figure),
	);
	return { league, ...rules, estimated };
}

function regionRules([top, region]: [string, TopLeague]) {
	const { minimumSalary, salaryCap, seconds, published = [] } = region;
	const residentFrom = [top, ...seconds, ...(region.alsoResident ?? [])];
	const quarter = (dollars: number) => dollars / SECOND_DIVISION_PARTS;
	return [
		rulesOf(top, { minimumSalary, salaryCap, residentFrom, published }),
		...seconds.map((second) =>
			rulesOf(second, {
				minimumSalary: quarter(minimumSalary),
				salaryCap: salaryCap === undefined ? undefined : quarter(salaryCap),
				// A second division also takes the residents its top league shares.
				residentFrom,
				published: [],
			}),
		),
	];
}

export const LEAGUE_RULES: readonly LeagueRules[] = z.array(leagueRules).parse([
	...Object.entries(TOP_LEAGUES).flatMap(regionRules),
	{
		league: "rift-league",
		...common,
		minimumSalary: 20_000,
		residentFrom: ["rift-league"],
		estimated: [],
	},
]);

/** The domestic parent, excluding shared import exemptions (LRN and LRS). */
export const domesticLeagues = new Map(
	Object.entries(TOP_LEAGUES).flatMap(([top, { seconds }]) =>
		[top, ...seconds].map((league) => [league, top] as const),
	),
);
