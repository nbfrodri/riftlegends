import type {
	ClubBudget,
	LeagueFinances,
	LeagueRules,
	Money,
	TeamStatSums,
} from "@rift-legends/contracts";
import { SCALE } from "../math/fixed";
import { assertSafeInteger, idiv, max, min, roundHalfEven } from "../math/int";

/** The rules and the finances of a league, without what is estimated. */
type League = Omit<LeagueRules, "salaryCap" | "estimated"> &
	Omit<LeagueFinances, "league" | "salaryShare" | "estimated">;

export interface BudgetInput {
	readonly league: League;
	/** The club's place among the seeds of its league, from 1. */
	readonly leagueRank: number;
	/** What its fans bring in once they have moved (#2014); absent, its seed's. */
	readonly fans?: Money;
	/** Club reputation from 0 to 10,000. */
	readonly reputation: number;
	/** Previous year's team stats (content in year one), null without results. */
	readonly results: Pick<TeamStatSums, "wins"> | null;
	/** Last season's, one per objective of the board. */
	readonly verdicts: readonly { readonly met: boolean }[];
	readonly unspent: Money;
}

function nonnegative(value: number) {
	assertSafeInteger(value);
	if (value < 0) throw new RangeError(`Negative amount: ${value}`);
	return value;
}

function share(amount: Money, rate: number) {
	if (nonnegative(rate) > SCALE) throw new RangeError(`Invalid share: ${rate}`);
	return roundHalfEven(amount * rate, SCALE);
}

/**
 * What its seed brings in or, once its fans have moved, what they do and the
 * same share of the first club's sponsors.
 */
function tariffs({ league: { bySeed }, leagueRank, fans }: BudgetInput) {
	const row = bySeed[fans === undefined ? leagueRank - 1 : 0];
	if (!row) throw new RangeError(`Missing tariffs for seed ${leagueRank}`);
	if (fans === undefined) return row;
	return {
		fans,
		sponsorship: roundHalfEven(fans * row.sponsorship, max(1, row.fans)),
	};
}

function clubIncome(input: BudgetInput) {
	const { league, reputation, results } = input;
	const row = tariffs(input);
	const distribution = nonnegative(league.distribution);
	const sponsorship = share(nonnegative(row.sponsorship), reputation);
	const prizes =
		nonnegative(league.prizePerWin) * nonnegative(results?.wins ?? 0);
	const fans = nonnegative(row.fans);
	return {
		value: nonnegative(distribution + sponsorship + prizes + fans),
		parts: { distribution, sponsorship, prizes, fans },
	};
}

function transferBudget(
	income: Money,
	{ league, verdicts, unspent }: BudgetInput,
) {
	const base = share(income, league.transferShare);
	const missed = verdicts.reduce(
		(sum, verdict) => (verdict.met ? sum : sum + 1),
		0,
	);
	// Each miss costs an equal share of the maximum cut. Rounding must
	// never take more than half, even when the base is an odd dollar amount.
	const cut =
		missed === 0
			? 0
			: min(roundHalfEven(base * missed, 2 * verdicts.length), idiv(base, 2));
	const annual = base - cut;
	const carryover = min(roundHalfEven(nonnegative(unspent), 2), annual);
	return {
		value: nonnegative(annual + carryover),
		parts: { base, objectives: annual - base, carryover },
	};
}

/**
 * What the board allows for the wages of the club and its academy. The league
 * cap is a separate limit, without the academy (plan 53 §4.4).
 */
function wageCap(income: Money, league: League) {
	const base = share(income, league.wageShare);
	const value = max(base, league.minimumSalary * league.minRosterSize);
	return { value, parts: { base, leagueMinimum: value - base } };
}

/** Plan 30 B1–B5. Each signed dollar breakdown sums to its value. */
export function clubBudget(input: BudgetInput): ClubBudget {
	const income = clubIncome(input);
	return {
		income,
		transferBudget: transferBudget(income.value, input),
		wageCap: wageCap(income.value, input.league),
	};
}

interface Cap {
	readonly cap: number;
	readonly left: number;
}

/**
 * Both caps are hard, so the one that leaves less is the one that counts (P2).
 * It is not always the lower: the academy only counts for the board's.
 */
export const countingCap = (board: Cap, league: Cap | null) =>
	league && league.left < board.left
		? ({ by: "league", ...league } as const)
		: ({ by: "board", ...board } as const);
