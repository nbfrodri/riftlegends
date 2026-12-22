import {
	type LeagueFinances,
	leagueFinances as leagueFinancesSchema,
	MARKET_VALUE,
} from "@rift-legends/contracts";
import { z } from "zod";
import { SCALE } from "../math/fixed";
import { idiv, roundHalfEven } from "../math/int";
import { LEAGUE_RULES } from "./league-rules";

// Plan 30 §3 (#1609): one rule gives the income of every club. The league
// money of a club is what the LCK shared in 2024 times what its league pays.
// Nobody publishes the commercial income of the clubs, so each top league has
// the one its most stretched club needs to pay its squad. The second divisions
// share a single base times what their league pays, so one club with a large
// squad does not make its whole league rich.

/** 18.7 billion won for ten clubs. */
const LEAGUE_MONEY = 1_370_000;
/** By results, as in Riot's global revenue pool; the rest is shared equally. */
const PRIZES = 3500;
/** Of the commercial income. The rest, from fans, ignores the reputation. */
const SPONSORSHIP = 6000;
/** Commercial income of the last seed of a top league, against the first's. */
const LAST_SEED = 5000;
/** Commercial income of a second division's club, times what its league pays. */
const SECOND_DIVISION = 6_500_000;

/**
 * An average LEC starter earned 240,000 euros in 2025, 35 % of the value the
 * game gives them. The Korean league says salaries are well over half of what
 * its clubs spend.
 */
const SHARES = { salaryShare: 3500, transferShare: 2000, wageShare: 6000 };

const times = (dollars: number, share: number) =>
	roundHalfEven(dollars * share, SCALE);

interface League {
	readonly clubs: number;
	/** Average wins of a club in a year, to share the prizes. */
	readonly wins: number;
	/** Sponsorship and fans of the first seed at full reputation. */
	readonly commercial: number;
	readonly lastSeed: number;
}

const top = (clubs: number, wins: number, commercial: number): League => ({
	clubs,
	wins,
	commercial,
	lastSeed: LAST_SEED,
});

/** Without matches, no seed is worth more than another. */
const second = (clubs: number, pays: number): League => ({
	clubs,
	wins: 30,
	commercial: times(SECOND_DIVISION, pays),
	lastSeed: SCALE,
});

const TOP_LEAGUES: Readonly<Record<string, League>> = {
	LCK: top(10, 50, 19_500_000),
	LPL: top(14, 48, 14_000_000),
	LEC: top(10, 32, 7_500_000),
	LCS: top(8, 33, 6_500_000),
	LCP: top(8, 35, 6_000_000),
	CBLOL: top(8, 34, 3_500_000),
	"rift-league": top(8, 40, 10_000_000),
};

const SECOND_DIVISION_CLUBS: Readonly<Record<string, number>> = {
	"LCK CL": 10,
	LFL: 10,
	LES: 8,
	PRM: 10,
	TCL: 9,
	NACL: 10,
	LRN: 8,
	VCS: 6,
	LJL: 8,
	PCS: 8,
	CD: 10,
	LRS: 8,
};

/** Published amounts are not that exact. */
const thousands = (dollars: number) => roundHalfEven(dollars, 1000) * 1000;

function financesOf(league: string) {
	const pays = MARKET_VALUE.league[league]?.factor ?? 0;
	const clubs = SECOND_DIVISION_CLUBS[league];
	const row = clubs === undefined ? TOP_LEAGUES[league] : second(clubs, pays);
	if (!row || !pays) throw new RangeError(`League without finances: ${league}`);
	const pool = times(LEAGUE_MONEY, pays);
	const prizes = times(pool, PRIZES);
	const bySeed = Array.from({ length: row.clubs }, (_, index) => {
		const weight = SCALE - idiv((SCALE - row.lastSeed) * index, row.clubs - 1);
		const commercial = times(row.commercial, weight);
		const sponsorship = thousands(times(commercial, SPONSORSHIP));
		return { sponsorship, fans: thousands(commercial) - sponsorship };
	});
	const finances = {
		distribution: thousands(pool - prizes),
		prizePerWin: roundHalfEven(prizes, row.wins),
		bySeed,
		...SHARES,
	};
	const estimated = league === "rift-league" ? [] : Object.keys(finances);
	return { league, ...finances, estimated };
}

export const LEAGUE_FINANCES: readonly LeagueFinances[] = z
	.array(leagueFinancesSchema)
	.parse(LEAGUE_RULES.map(({ league }) => financesOf(league)));

/** The rules and the finances of a league, as `clubBudget` takes them. */
export function leagueFinances(league: string) {
	const rules = LEAGUE_RULES.find((row) => row.league === league);
	const finances = LEAGUE_FINANCES.find((row) => row.league === league);
	if (!rules || !finances)
		throw new RangeError(`League without finances: ${league}`);
	return {
		...rules,
		...finances,
		estimated: [...rules.estimated, ...finances.estimated],
	};
}
