import type {
	BudgetRequest,
	ClubBudget,
	FinanceFact,
} from "@rift-legends/contracts";
import { type ClubFinances, type MoneyMove, transfersLeft } from "./limits";

// The money of a season is the fold of its `finance.*` facts (plan 30, H1).
// The career folds them as it emits them and again when it is read back, so
// both give the same and nothing of it is saved in the state.

interface ClubSeason {
	readonly budget: ClubBudget;
	readonly moves: readonly MoneyMove[];
}

export interface SeasonFinances {
	readonly season: number;
	/** Every club of the season, the user's and the AI's. */
	readonly clubs: ReadonlyMap<string, ClubSeason>;
	/** The user's only request of the season, at the club they had then. */
	readonly request: BudgetRequest | null;
}

/** The season as its boards open it: nothing spent, nothing asked. */
export function openFinances({
	season,
	clubs,
}: Omit<
	Extract<FinanceFact, { type: "finance.budgetSet" }>,
	"type" | "position"
>): SeasonFinances {
	return {
		season,
		clubs: new Map(
			clubs.map(({ team, ...budget }) => [team, { budget, moves: [] }]),
		),
		request: null,
	};
}

function withMove(
	finances: SeasonFinances,
	{ team, kind, amount }: Extract<FinanceFact, { type: "finance.moved" }>,
): SeasonFinances {
	const club = finances.clubs.get(team);
	if (!club) throw new RangeError(`${team} has no budget`);
	const moves = [...club.moves, { kind, amount }];
	return {
		...finances,
		clubs: new Map(finances.clubs).set(team, { ...club, moves }),
	};
}

/** `null` until a season has its budgets. */
export function foldFinances(
	finances: SeasonFinances | null,
	facts: readonly FinanceFact[],
): SeasonFinances | null {
	let next = finances;
	for (const fact of facts) {
		if (fact.type === "finance.budgetSet") next = openFinances(fact);
		else if (!next) throw new RangeError(`${fact.type} without a budget`);
		else if (fact.type === "finance.moved") next = withMove(next, fact);
		else {
			const { type: _, position: __, ...request } = fact;
			next = { ...next, request };
		}
	}
	return next;
}

/** What the board added to the club's transfer budget. */
export const grantedTo = ({ request }: SeasonFinances, team: string) =>
	request?.team === team ? request.granted : 0;

/** What the limits of every operation read of a club's money (L1 to L5). */
export function boardLimits(
	finances: SeasonFinances,
	team: string,
): Pick<ClubFinances, "transferBudget" | "wageCap" | "moves"> | null {
	const club = finances.clubs.get(team);
	if (!club) return null;
	const { budget, moves } = club;
	return {
		transferBudget: budget.transferBudget.value + grantedTo(finances, team),
		wageCap: budget.wageCap.value,
		moves,
	};
}

/** The transfer budget a club has left, half of which it carries over (P1). */
export function unspentOf(finances: SeasonFinances, team: string) {
	const limits = boardLimits(finances, team);
	return limits ? transfersLeft(limits) : 0;
}
