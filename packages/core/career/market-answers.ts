import {
	MAX_CONTRACT_MONEY,
	MAX_ROUNDS,
	type MarketNegotiation,
	type PlayerContract,
} from "@rift-legends/contracts";
import {
	type ClubFinances,
	limitsAfter,
	type MarketOffer,
	reserveOffer,
} from "../finance/limits";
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
	personOf,
} from "./market-deals";
import { importRefusal } from "./market-imports";
import {
	contractFor,
	contractOf,
	leagueOf,
	type MarketPlayer,
	type MarketState,
	offerFrom,
	playerIn,
	situationOf,
} from "./market-people";
import { valueIn } from "./market-value";

// Who answers an offer for a player, and what (plan 17, N1, N2 and N5; #1617):
// the limits of the club that makes it, the AI club that has him and then he.
// The rules are the same whoever makes the offer.

type Contract = Career["contracts"][number];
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
	next: MarketNegotiation,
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
	{ offerId }: Pick<MarketNegotiation, "offerId">,
	by: "club" | "player" | "staff",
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
	{ asks: _, ...offer }: MarketNegotiation,
	asks?: MarketNegotiation["asks"],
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
	{ kind, fee }: Pick<MarketNegotiation, "kind" | "fee">,
	contract: Contract,
): MarketOffer {
	if (kind === "buyout") return { kind, fee, contract };
	// Only players have a price: the staff's clubs get their clause.
	if (kind === "transfer" && "player" in contract)
		return { kind, fee, contract };
	const inForce = state.career.contracts.some(
		(current) =>
			personOf(current) === personOf(contract) &&
			current.untilSeason >= state.season.year,
	);
	// Someone who stayed with a finished contract signs anew.
	return { kind: kind === "renew" && inForce ? "renew" : "sign", contract };
}

/** The club that makes `offer`, without what its last round holds. */
export function clubWithout(
	state: MarketState,
	{ offerId, from }: MarketNegotiation,
) {
	const market = without(state.career, offerId);
	return clubFinances({ ...state, career: { ...state.career, market } }, from);
}

/** Why `offer` breaks a limit of the club that makes it, if so (N5, D6). */
export function limitRefusal(
	state: MarketState,
	offer: MarketNegotiation,
	contract: Contract,
): Rejected | null {
	const player = "player" in offer && playerIn(state, offer.player);
	return (
		refusedBy(clubWithout(state, offer), (club) =>
			reserveOffer(club, limitOffer(state, offer, contract)),
		) ?? (player ? importRefusal(state, player, offer.from) : null)
	);
}

/** What the club that makes `offer` would have left once it is signed. */
export function limitsWith(
	state: MarketState,
	offer: MarketNegotiation,
	contract: Contract,
) {
	const club = clubWithout(state, offer);
	return club && limitsAfter(club, limitOffer(state, offer, contract));
}

/** The limit of `club` that `operation` breaks, as a command refuses it. */
export function refusedBy(
	club: ClubFinances | null,
	operation: (club: ClubFinances) => ReturnType<typeof reserveOffer>,
): Rejected | null {
	if (!club) return reject("wrong-action");
	const result = operation(club);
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
	return inRound(offer, decision);
}

/** An answer as the round allows it, or null for an illegal offer. */
export function inRound(
	offer: Pick<MarketNegotiation, "round">,
	decision: ReturnType<typeof decidePlayerOffer>,
) {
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
	return answerWith(
		state.career,
		offer,
		{ by: "player", decision: decide(state, player, offer) },
		() => closeDeal(state, offer, contract),
	);
}

/** Tells the answer of who has the last word; a yes `close`s the deal. */
export function answerWith(
	career: Career,
	offer: MarketNegotiation,
	{
		by,
		decision,
	}: {
		readonly by: "player" | "staff";
		readonly decision: ReturnType<typeof inRound>;
	},
	close: () => MarketStep,
): MarketStep {
	if (!decision)
		return {
			career: answeredBack(career, offer),
			facts: [answered(offer, by, "reject")],
		};
	const { answer, ...details } = decision;
	const fact = answered(offer, by, answer, details);
	if (answer === "accept") {
		const deal = close();
		return { career: deal.career, facts: [fact, ...deal.facts] };
	}
	const asks = answer === "counter" ? { by, amount: decision.ask } : undefined;
	return { career: answeredBack(career, offer, asks), facts: [fact] };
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
