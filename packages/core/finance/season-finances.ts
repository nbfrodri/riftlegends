import type {
	BudgetRequest,
	ClubBudget,
	FinanceFact,
} from "@rift-legends/contracts";
import { max } from "../math/int";
import { type ClubFinances, type MoneyMove, transfersLeft } from "./limits";

// The money of a season is the fold of its `finance.*` facts (plan 30, H1).
// The career folds them as it emits them and again when it is read back, so
// both give the same and nothing of it is saved in the state.

interface ClubSeason {
	readonly budget: ClubBudget;
	readonly moves: readonly MoneyMove[];
}

type Told<Type extends FinanceFact["type"]> = Omit<
	Extract<FinanceFact, { type: Type }>,
	"type" | "position"
>;

export interface SeasonFinances {
	readonly season: number;
	/** Every club of the season, the user's and the AI's. */
	readonly clubs: ReadonlyMap<string, ClubSeason>;
	/** The user's only request of the season, at the club they had then. */
	readonly request: BudgetRequest | null;
	/** What decisions give or take, this season and the next (plan 55, B4). */
	readonly adjustments: readonly Told<"finance.adjusted">[];
}

/** The season as its boards open it: nothing spent, only what was due. */
export function openFinances({
	season,
	clubs,
	adjusted = [],
}: Told<"finance.budgetSet">): SeasonFinances {
	return {
		season,
		clubs: new Map(
			clubs.map(({ team, ...budget }) => [team, { budget, moves: [] }]),
		),
		request: null,
		adjustments: adjusted.map((due) => ({ ...due, season })),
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

function withAdjustment(
	finances: SeasonFinances,
	{
		type: _,
		position: __,
		...adjustment
	}: Extract<FinanceFact, { type: "finance.adjusted" }>,
): SeasonFinances {
	const { team, season } = adjustment;
	if (!finances.clubs.has(team)) throw new RangeError(`${team} has no budget`);
	if (season !== finances.season && season !== finances.season + 1)
		throw new RangeError(`${finances.season} cannot adjust ${season}`);
	return { ...finances, adjustments: [...finances.adjustments, adjustment] };
}

/** The season once `fact` happened to its budgets. */
function withFact(
	finances: SeasonFinances,
	fact: Exclude<FinanceFact, { type: "finance.budgetSet" }>,
): SeasonFinances {
	switch (fact.type) {
		case "finance.moved":
			return withMove(finances, fact);
		case "finance.adjusted":
			return withAdjustment(finances, fact);
		case "finance.requestResolved": {
			const { type: _, position: __, ...request } = fact;
			return { ...finances, request };
		}
		default:
			return fact satisfies never;
	}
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
		else next = withFact(next, fact);
	}
	return next;
}

/** What the board added to the club's transfer budget. */
export const grantedTo = ({ request }: SeasonFinances, team: string) =>
	request?.team === team ? request.granted : 0;

/** What the decisions of `team` give or take, this season or the next. */
export const adjustmentsOf = ({ adjustments }: SeasonFinances, team: string) =>
	adjustments
		.filter((adjustment) => adjustment.team === team)
		.map(({ team: _, ...adjustment }) => adjustment);

/** What the limits of every operation read of a club's money (L1 to L5). */
export function boardLimits(
	finances: SeasonFinances,
	team: string,
): Pick<ClubFinances, "transferBudget" | "wageCap" | "moves"> | null {
	const club = finances.clubs.get(team);
	if (!club) return null;
	const { budget, moves } = club;
	const adjusted = { transfers: 0, wageCap: 0 };
	for (const { season, kind, amount } of adjustmentsOf(finances, team))
		if (season === finances.season) adjusted[kind] += amount;
	return {
		transferBudget:
			budget.transferBudget.value +
			grantedTo(finances, team) +
			adjusted.transfers,
		wageCap: budget.wageCap.value + adjusted.wageCap,
		moves,
	};
}

/**
 * The transfer budget a club has left, half of which it carries over (P1). A
 * decision can take what it had already spent: then it has none.
 */
export function unspentOf(finances: SeasonFinances, team: string) {
	const limits = boardLimits(finances, team);
	return limits ? max(0, transfersLeft(limits)) : 0;
}
