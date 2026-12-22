import type { LeagueRules, Money, TeamStatSums } from "@rift-legends/contracts";
import type { BoardObjectives, ObjectiveVerdict } from "../career/objectives";
import { times } from "../market/factors";
import { SCALE } from "../math/fixed";
import {
	assertSafeInteger,
	clamp,
	idiv,
	max,
	min,
	roundHalfEven,
} from "../math/int";

// Plan 30 §3 sets the limits but leaves league tariffs and shares to calibration.
interface LeagueFinances extends LeagueRules {
	readonly distribution: Money;
	readonly prizePerWin: Money;
	/** Best seed first. Sponsorship is the amount at full reputation. */
	readonly bySeed: readonly {
		readonly sponsorship: Money;
		readonly fans: Money;
	}[];
	/** Shares of annual income in units of 1/10,000. */
	readonly transferShare: number;
	readonly wageShare: number;
}

export interface BudgetInput extends Pick<BoardObjectives, "leagueRank"> {
	readonly league: LeagueFinances;
	/** Club reputation from 0 to 10,000. */
	readonly reputation: number;
	/** Previous year's team stats (content in year one), null without results. */
	readonly results: Pick<TeamStatSums, "wins"> | null;
	readonly verdicts: readonly ObjectiveVerdict[];
	readonly unspent: Money;
}

function nonnegative(value: number) {
	assertSafeInteger(value);
	if (value < 0) throw new RangeError(`Negative amount: ${value}`);
	return value;
}

function share(amount: Money, rate: number) {
	if (nonnegative(rate) > SCALE) throw new RangeError(`Invalid share: ${rate}`);
	return times(amount, rate);
}

function clubIncome({ league, leagueRank, reputation, results }: BudgetInput) {
	const row = league.bySeed[leagueRank - 1];
	if (!row) throw new RangeError(`Missing tariffs for seed ${leagueRank}`);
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

function wageCap(income: Money, league: LeagueFinances) {
	const base = share(income, league.wageShare);
	const minimum = league.minimumSalary * league.minRosterSize;
	const value = clamp(
		base,
		minimum,
		league.salaryCap ?? Number.MAX_SAFE_INTEGER,
	);
	return {
		value,
		parts: {
			base,
			leagueMinimum: max(0, value - base),
			leagueCap: min(0, value - base),
		},
	};
}

/** Plan 30 B1–B5. Each signed dollar breakdown sums to its value. */
export function clubBudget(input: BudgetInput) {
	const income = clubIncome(input);
	return {
		income,
		transferBudget: transferBudget(income.value, input),
		wageCap: wageCap(income.value, input.league),
	};
}
