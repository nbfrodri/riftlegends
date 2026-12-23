import {
	MAX_CONTRACT_MONEY,
	MAX_ROUNDS,
	type PlayerContract,
} from "@rift-legends/contracts";
import { type MarketOffer, reserveOffer } from "../finance/limits";
import { decidePlayerOffer } from "../market/decision";
import { transferTerms } from "../market/transfer";
import type { Emitted } from "../server/dispatcher";
import { reject } from "../server/reject";
import type { Career } from "./career";
import { clubFinances } from "./market-budget";
import {
	closeDeal,
	type MarketStep,
	type PlayerNegotiation,
} from "./market-deals";
import {
	contractFor,
	contractOf,
	leagueOf,
	type MarketPlayer,
	type MarketState,
	offerFrom,
	situationOf,
	valueIn,
} from "./market-people";

// Who answers an offer for a player, and what (plan 17, N1, N2 and N5; #1617):
// the limits of the club that makes it, the AI club that has him and then he.
// The rules are the same whoever makes the offer.

export type Rejected = ReturnType<typeof reject>;

/** The market without the offer, whose money is free again. */
const without = ({ market }: Career, offerId: string) => ({
	...market,
	negotiations: market.negotiations.filter(
		(offer) => offer.offerId !== offerId,
	),
});

/** Saves `next` in place of the negotiation it goes on with. */
export function keepNegotiation(
	career: Career,
	next: PlayerNegotiation,
): Career {
	const { negotiations, ...market } = without(career, next.offerId);
	return {
		...career,
		market: {
			...market,
			negotiations: [...negotiations, next],
		},
	};
}

export const answered = (
	{ offerId }: Pick<PlayerNegotiation, "offerId">,
	by: "club" | "player",
	answer: string,
	details: object = {},
): Emitted => ({
	type: "market.offerAnswered",
	offerId,
	by,
	answer,
	...details,
});

/** The offer waits for its club again, or ends with the last round (P3). */
export function answeredBack(
	career: Career,
	{ asks: _, ...offer }: PlayerNegotiation,
	asks?: PlayerNegotiation["asks"],
) {
	const over = offer.round === MAX_ROUNDS;
	return keepNegotiation(career, {
		...offer,
		status: over ? "over" : "open",
		...(asks && !over && { asks }),
	});
}

/** What his club asks for him, and his clause; nulls without a contract. */
export function termsOf(state: MarketState, player: MarketPlayer) {
	const none = { price: null, buyout: null };
	if (player.team === null) return none;
	return transferTerms(
		contractOf(state, player.id) ?? null,
		state.season.year,
		valueIn(state, player, leagueOf(state, player.team)),
	);
}

/** The offer as the limits read it, with the contract he would sign. */
function limitOffer(
	state: MarketState,
	{ kind, fee }: Pick<PlayerNegotiation, "kind" | "fee">,
	contract: PlayerContract,
): MarketOffer {
	if (kind === "transfer" || kind === "buyout") return { kind, fee, contract };
	const current = contractOf(state, contract.player);
	const inForce =
		current !== undefined && current.untilSeason >= state.season.year;
	// Someone who stayed with a finished contract signs anew.
	return { kind: kind === "renew" && !inForce ? "sign" : kind, contract };
}

/** The club that makes `offer`, without what its last round holds. */
export function clubWithout(
	state: MarketState,
	{ offerId, from }: PlayerNegotiation,
) {
	const market = without(state.career, offerId);
	return clubFinances({ ...state, career: { ...state.career, market } }, from);
}

/** Why `offer` breaks a limit of the club that makes it, if it does (N5). */
export function limitRefusal(
	state: MarketState,
	offer: PlayerNegotiation,
	contract: PlayerContract,
): Rejected | null {
	const club = clubWithout(state, offer);
	if (!club) return reject("wrong-action");
	const result = reserveOffer(club, limitOffer(state, offer, contract));
	if (result.ok) return null;
	const { ok: _, code, ...params } = result;
	return reject(code, params);
}

/** A legal offer's answer; in the last round he no longer asks for more. */
export function decide(
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
) {
	const decision = decidePlayerOffer(
		situationOf(state, player, offer.from, offer.window),
		offerFrom(state, player, offer.from, { ...offer, id: offer.offerId }),
	);
	if (decision.answer === "league-rule") return null;
	const { components } = decision;
	if (decision.answer !== "counter")
		return { answer: decision.answer, components };
	const { ask } = decision;
	return offer.round === MAX_ROUNDS || ask > MAX_CONTRACT_MONEY
		? { answer: "reject" as const, components }
		: { answer: "counter" as const, ask, components };
}

/** The player answers an offer his club took, and a yes closes the deal. */
export function askPlayer(
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
	contract: PlayerContract,
): MarketStep {
	const decision = decide(state, player, offer);
	if (!decision)
		return {
			career: answeredBack(state.career, offer),
			facts: [answered(offer, "player", "reject")],
		};
	const { answer, ...details } = decision;
	const fact = answered(offer, "player", answer, details);
	if (answer === "accept") {
		const deal = closeDeal(state, offer, contract);
		return { career: deal.career, facts: [fact, ...deal.facts] };
	}
	const asks =
		answer === "counter"
			? { by: "player" as const, amount: decision.ask }
			: undefined;
	return { career: answeredBack(state.career, offer, asks), facts: [fact] };
}

/** An AI club answers: at its price or above it, yes (N2). */
function askClub(
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
): { readonly sells: boolean } & MarketStep {
	const { price } = termsOf(state, player);
	const { career } = state;
	if (offer.kind !== "transfer") return { sells: true, career, facts: [] };
	if (price !== null && offer.fee >= price)
		return { sells: true, career, facts: [answered(offer, "club", "accept")] };
	const amount = offer.round < MAX_ROUNDS ? price : null;
	const asks = amount === null ? undefined : { by: "club" as const, amount };
	return {
		sells: false,
		career: answeredBack(career, offer, asks),
		facts: [
			asks
				? answered(offer, "club", "counter", { ask: asks.amount })
				: answered(offer, "club", "reject"),
		],
	};
}

/** The club, unless the user has it, and then the player answer an offer. */
export function resolveOffer(
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
): MarketStep {
	const club = askClub(state, player, offer);
	if (!club.sells) return club;
	const contract = contractFor(state, player, offer.from, offer);
	const own = askPlayer(state, player, offer, contract);
	return { career: own.career, facts: [...club.facts, ...own.facts] };
}
