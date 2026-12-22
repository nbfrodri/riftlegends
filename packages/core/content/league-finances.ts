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
// Nobody publishes the commercial income of the clubs, so each league has the
// one its most stretched club needs to pay its squad.

/** 18.7 billion won for ten clubs. */
const LEAGUE_MONEY = 1_370_000;
/** By results, as in Riot's global revenue pool; the rest is shared equally. */
const PRIZES = 3500;
/** Of the commercial income. The rest, from fans, ignores the reputation. */
const SPONSORSHIP = 6000;
/** Commercial income of the last seed, against the first's. */
const LAST_SEED = 5000;

/**
 * An average LEC starter earned 240,000 euros in 2025, 35 % of the value the
 * game gives them. The Korean league says salaries are well over half of what
 * its clubs spend.
 */
const SHARES = { salaryShare: 3500, transferShare: 2000, wageShare: 6000 };

interface League {
	readonly clubs: number;
	/** Average wins of a club in a year, to share the prizes. */
	readonly wins: number;
	/** Sponsorship and fans of the first seed at full reputation. */
	readonly commercial: number;
}

const second = (clubs: number, commercial: number): League => ({
	clubs,
	wins: 30,
	commercial,
});

const LEAGUES: Readonly<Record<string, League>> = {
	LCK: { clubs: 10, wins: 50, commercial: 19_500_000 },
	LPL: { clubs: 14, wins: 48, commercial: 14_000_000 },
	LEC: { clubs: 10, wins: 32, commercial: 7_500_000 },
	LCS: { clubs: 8, wins: 33, commercial: 6_500_000 },
	LCP: { clubs: 8, wins: 35, commercial: 6_000_000 },
	CBLOL: { clubs: 8, wins: 34, commercial: 3_500_000 },
	"LCK CL": second(10, 1_200_000),
	LFL: second(10, 1_000_000),
	LES: second(8, 1_100_000),
	PRM: second(10, 900_000),
	TCL: second(9, 2_350_000),
	NACL: second(10, 600_000),
	LRN: second(8, 1_950_000),
	VCS: second(6, 800_000),
	LJL: second(8, 500_000),
	PCS: second(8, 350_000),
	CD: second(10, 150_000),
	LRS: second(8, 550_000),
	"rift-league": { clubs: 8, wins: 40, commercial: 10_000_000 },
};

/** Published amounts are not that exact. */
const thousands = (dollars: number) => roundHalfEven(dollars, 1000) * 1000;

const times = (dollars: number, share: number) =>
	roundHalfEven(dollars * share, SCALE);

function financesOf(league: string) {
	const row = LEAGUES[league];
	const pays = MARKET_VALUE.league[league];
	if (!row || !pays) throw new RangeError(`League without finances: ${league}`);
	const pool = times(LEAGUE_MONEY, pays.factor);
	const prizes = times(pool, PRIZES);
	const bySeed = Array.from({ length: row.clubs }, (_, index) => {
		const weight = SCALE - idiv((SCALE - LAST_SEED) * index, row.clubs - 1);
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
