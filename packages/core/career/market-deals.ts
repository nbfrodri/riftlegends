import {
	type FinanceFact,
	financeFacts,
	type MarketNegotiation,
	type PlayerContract,
	type SavedMarket,
} from "@rift-legends/contracts";
import { foldFinances } from "../finance/season-finances";
import type { Emitted } from "../server/dispatcher";
import type { Career } from "./career";
import { movements } from "./history";
import { awaitsAnswer } from "./market-budget";
import type { MarketState } from "./market-people";
import { withRosterMoves } from "./rosters";

// What a deal of the market changes in a career (#1617). Rosters and money
// follow the facts, as they do when the career is read back (plan 30, H1);
// contracts and offers are in the state.

export const NO_MARKET: Career["market"] = {
	negotiations: [],
	unsettled: [],
	joined: {},
	requests: [],
	listed: [],
	treatment: {},
};

/** A saved market with every field: those of the requests came later (#1618). */
export const readMarket = (
	saved: SavedMarket = NO_MARKET,
): Career["market"] => ({
	...saved,
	requests: saved.requests ?? [],
	listed: saved.listed ?? [],
	treatment: saved.treatment ?? {},
});

/** A negotiation of a player: the staff's are #1941's. */
export type PlayerNegotiation = Extract<
	MarketNegotiation,
	{ readonly player: unknown }
>;

export interface MarketStep {
	readonly career: Career;
	readonly facts: readonly Emitted[];
}

/** The steps of `run` over `items`, one after another, with all their facts. */
export function inTurn<T>(
	career: Career,
	items: readonly T[],
	run: (career: Career, item: T) => MarketStep,
): MarketStep {
	let step: MarketStep = { career, facts: [] };
	for (const item of items) {
		const next = run(step.career, item);
		step = { career: next.career, facts: [...step.facts, ...next.facts] };
	}
	return step;
}

/** The money the fact moves, in the form the season's fold takes. */
const asFinance = (fact: Emitted): FinanceFact[] =>
	fact.type.startsWith("finance.")
		? [financeFacts.schema.parse({ ...fact, position: 0 })]
		: [];

/**
 * The career once `facts` happened: who leaves a club without joining another
 * is left without a contract. Whoever signs one brings it apart.
 */
export function withMarketFacts(
	{ career, season, day }: MarketState,
	facts: readonly Emitted[],
): Career {
	const moves = facts.flatMap((fact) =>
		movements({ ...fact, position: 0 }, season.year, day),
	);
	const freed = new Set(
		moves.filter(({ to }) => to === null).map(({ person }) => person),
	);
	const moved = withRosterMoves(career, moves);
	const money = facts.flatMap(asFinance);
	if (!freed.size && !money.length) return moved;
	return {
		...moved,
		contracts: moved.contracts.filter(
			(contract) => !freed.has(personOf(contract)),
		),
		finances: foldFinances(career.finances, money),
	};
}

const personOf = (contract: Career["contracts"][number]): string =>
	"player" in contract ? contract.player : contract.staff;

export const signedTerms = ({
	salary,
	untilSeason,
	buyout,
}: PlayerContract) => ({
	salary,
	untilSeason,
	...(buyout !== undefined && { buyout }),
});

/** The facts of a deal, with the money of both clubs in the same block. */
function dealFacts(
	day: number,
	{ kind, from, to, player, fee }: PlayerNegotiation,
	contract: PlayerContract,
): Emitted[] {
	if (kind === "renew")
		return [
			{
				type: "contract.renewed",
				player,
				team: from,
				contract: signedTerms(contract),
			},
		];
	const signed = {
		type: "market.transferred",
		day,
		player,
		from: to,
		to: from,
		fee,
	};
	if (to === null) return [signed];
	const moved = { type: "finance.moved", amount: fee, player };
	return [
		signed,
		{ ...moved, team: from, kind, counterpart: to },
		{ ...moved, team: to, kind: "sale", counterpart: from },
	];
}

/** Takes out the offers that `ends`; those nobody answered have expired. */
export function expireOffers(
	career: Career,
	ends: (offer: MarketNegotiation) => boolean,
): MarketStep {
	const { market } = career;
	const over = market.negotiations.filter(ends);
	return {
		career: over.length
			? {
					...career,
					market: {
						...market,
						negotiations: market.negotiations.filter((offer) => !ends(offer)),
					},
				}
			: career,
		facts: over.filter(awaitsAnswer).map((offer) => ({
			type: "market.offerAnswered",
			offerId: offer.offerId,
			by:
				offer.status === "received"
					? "club"
					: "player" in offer
						? "player"
						: "staff",
			answer: "expired",
		})),
	};
}

/**
 * Closes a deal that fits the club's limits: `contract` replaces the one he
 * had, and any other offer for him ends. Its club has nothing more to
 * negotiate with him until the next window (P3).
 */
export function closeDeal(
	state: MarketState,
	deal: PlayerNegotiation,
	contract: PlayerContract,
): MarketStep {
	const { player } = deal;
	const facts = dealFacts(state.day, deal, contract);
	const next = withMarketFacts(state, facts);
	const { unsettled, joined, negotiations } = next.market;
	const { asks: _, ...agreed } = deal;
	const others = expireOffers(
		{
			...next,
			contracts: [
				...next.contracts.filter((other) => personOf(other) !== player),
				contract,
			],
			market: {
				...next.market,
				negotiations: [
					...negotiations.filter(({ offerId }) => offerId !== deal.offerId),
					{ ...agreed, status: "over" },
				],
				unsettled: unsettled.filter((id) => id !== player),
				joined:
					deal.kind === "renew"
						? joined
						: { ...joined, [player]: state.season.year },
			},
		},
		(offer) =>
			"player" in offer &&
			offer.player === player &&
			offer.offerId !== deal.offerId,
	);
	return { career: others.career, facts: [...facts, ...others.facts] };
}
