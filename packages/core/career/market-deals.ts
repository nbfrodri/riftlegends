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
import { type Move, movements } from "./history";
import { awaitsAnswer } from "./market-budget";
import { NO_MARKET } from "./market-empty";
import { isUsers, type MarketState } from "./market-people";
import { withRosterMoves } from "./rosters";
import { foldTenures } from "./staff-tenure";

// What a deal of the market changes in a career (#1617). Rosters and money
// follow the facts, as they do when the career is read back (plan 30, H1);
// contracts and offers are in the state.

/** A saved market with every field: those of the requests came later (#1618). */
export const readMarket = (
	saved: SavedMarket = NO_MARKET,
): Career["market"] => ({
	...saved,
	requests: saved.requests ?? [],
	askedWindow: saved.askedWindow ?? 0,
	listed: saved.listed ?? [],
	treatment: saved.treatment ?? {},
	extended: saved.extended ?? [],
});

/** A negotiation of a player; the staff's are in `staff-market.ts`. */
export type PlayerNegotiation = Extract<
	MarketNegotiation,
	{ readonly player: unknown }
>;

export type StaffNegotiation = Exclude<MarketNegotiation, PlayerNegotiation>;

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

/**
 * `step` with the day in what it tells of the offers: the market also moves
 * between two days with series (#1887).
 */
export const onItsDay = (step: MarketStep, day: number): MarketStep => ({
	...step,
	facts: step.facts.map((fact) =>
		fact.type === "market.offerMade" || fact.type === "market.offerAnswered"
			? { ...fact, day }
			: fact,
	),
});

/** The money the fact moves, in the form the season's fold takes. */
const asFinance = (fact: Emitted): FinanceFact[] =>
	fact.type.startsWith("finance.")
		? [financeFacts.schema.parse({ ...fact, position: 0 })]
		: [];

/** Whoever changes club is not for sale there, nor unsettled by it (K3). */
function withoutMoved(
	market: Career["market"],
	moves: readonly Move[],
): Career["market"] {
	const gone = new Set(
		moves.flatMap(({ kind, person, from, to }) =>
			kind === "player" && from !== to ? [person] : [],
		),
	);
	if (!gone.size) return market;
	const stays = (id: string) => !gone.has(id);
	return {
		...market,
		listed: market.listed.filter(stays),
		unsettled: market.unsettled.filter(stays),
		extended: market.extended.filter(stays),
	};
}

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
	const moved = foldTenures(
		withRosterMoves(career, moves),
		facts.map((fact) => ({ year: season.year, fact })),
	);
	const market = withoutMoved(moved.market, moves);
	const next = market === moved.market ? moved : { ...moved, market };
	const money = facts.flatMap(asFinance);
	if (!freed.size && !money.length) return next;
	return {
		...next,
		contracts: next.contracts.filter(
			(contract) => !freed.has(personOf(contract)),
		),
		finances: foldFinances(career.finances, money),
	};
}

/** Whose contract or offer it is: one id is one person, in either role. */
export const personOf = (
	named: Career["contracts"][number] | MarketNegotiation,
): string => ("player" in named ? named.player : named.staff);

export const signedTerms = ({
	salary,
	untilSeason,
	buyout,
}: Career["contracts"][number]) => ({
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
				day,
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
		untilSeason: contract.untilSeason,
	};
	return [signed, ...paidFacts({ kind, from, to, fee }, { player })];
}

/** What both clubs of a deal tell of its money; a free person moves none. */
export const paidFacts = (
	{
		kind,
		from,
		to,
		fee,
	}: Pick<MarketNegotiation, "kind" | "from" | "to" | "fee">,
	person: { readonly player: string } | { readonly staff: string },
): Emitted[] => {
	if (to === null) return [];
	const moved = { type: "finance.moved", amount: fee, ...person };
	return [
		{ ...moved, team: from, kind, counterpart: to },
		{ ...moved, team: to, kind: "sale", counterpart: from },
	];
};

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
 * The career once `facts` closed `deal`: `contract` replaces the one the
 * person had, and any other offer for them ends. The club has nothing more to
 * negotiate with them until the next window (P3). One of the user's leaves
 * its mark, or they would never hear the no (P8).
 */
export function settleDeal(
	state: MarketState,
	deal: MarketNegotiation,
	contract: Career["contracts"][number],
	facts: readonly Emitted[],
): MarketStep {
	const person = personOf(deal);
	const next = withMarketFacts(state, facts);
	const { asks: _, ...agreed } = deal;
	const missed = next.market.negotiations
		.filter(
			(offer) =>
				personOf(offer) === person &&
				offer.offerId !== deal.offerId &&
				isUsers(next, offer.from) &&
				offer.status !== "over",
		)
		.map(({ asks: _, ...offer }) => ({
			...offer,
			status: "over" as const,
			lost: true as const,
		}));
	const others = expireOffers(
		{
			...next,
			contracts: [
				...next.contracts.filter((other) => personOf(other) !== person),
				contract,
			],
			market: {
				...next.market,
				negotiations: [
					...next.market.negotiations.filter(
						({ offerId }) => offerId !== deal.offerId,
					),
					{ ...agreed, status: "over", signed: true },
				],
			},
		},
		(offer) => personOf(offer) === person && offer.offerId !== deal.offerId,
	);
	const { market } = others.career;
	const negotiations = [...market.negotiations, ...missed];
	return {
		career: missed.length
			? { ...others.career, market: { ...market, negotiations } }
			: others.career,
		facts: [...facts, ...others.facts],
	};
}

/** Closes a deal for a player that fits the club's limits. */
export function closeDeal(
	state: MarketState,
	deal: PlayerNegotiation,
	contract: PlayerContract,
): MarketStep {
	const { player } = deal;
	const { career, facts } = settleDeal(
		state,
		deal,
		contract,
		dealFacts(state.day, deal, contract),
	);
	const { unsettled, listed, joined, extended } = career.market;
	return {
		career: {
			...career,
			market: {
				...career.market,
				unsettled: unsettled.filter((id) => id !== player),
				listed: listed.filter((id) => id !== player),
				extended: extended.filter((id) => id !== player),
				joined:
					deal.kind === "renew"
						? joined
						: { ...joined, [player]: state.season.year },
			},
		},
		facts,
	};
}
