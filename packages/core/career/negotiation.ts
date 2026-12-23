import {
	MAX_CONTRACT_MONEY,
	MAX_ROUNDS,
	type MarketOfferKind,
	type MarketTerms,
	type PlayerContract,
} from "@rift-legends/contracts";
import {
	type ClubFinances,
	type MarketOffer,
	reserveOffer,
} from "../finance/limits";
import { decidePlayerOffer } from "../market/decision";
import { transferTerms } from "../market/transfer";
import { min } from "../math/int";
import type { Emitted } from "../server/dispatcher";
import { reject } from "../server/reject";
import type { Career } from "./career";
import { canTrade, lastWindow, seasonWindows } from "./market-calendar";
import {
	closeDeal,
	type MarketStep,
	type PlayerNegotiation,
} from "./market-deals";
import {
	awaitsAnswer,
	clubFinances,
	contractFor,
	contractOf,
	leagueOf,
	type MarketPlayer,
	type MarketState,
	offerFrom,
	playerIn,
	situationOf,
	valueIn,
} from "./market-people";

// How an offer for a player goes (plan 17, N1 to N5; #1617). The rules are
// the same for the user's clubs and the AI's: `sendOffer` makes any club's.
// The club answers first and then the player, both at once, except the user
// for their own club and a free agent, who chooses on the next market day.

export type Rejected = ReturnType<typeof reject>;
export type MarketOutcome = ({ readonly ok: true } & MarketStep) | Rejected;

/** What a club puts on the table for one of the season's players. */
export interface ClubOffer extends MarketTerms {
	readonly from: string;
	readonly player: PlayerContract["player"];
}

export const isUsers = ({ team, sacked }: Career, club: string | null) =>
	!sacked && team === club;

/** Saves `next` in place of the negotiation it goes on with. */
export function keepNegotiation(
	career: Career,
	next: PlayerNegotiation,
): Career {
	const { market } = career;
	return {
		...career,
		market: {
			...market,
			negotiations: [
				...market.negotiations.filter(
					({ offerId }) => offerId !== next.offerId,
				),
				next,
			],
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

/** Why `offer` breaks a limit of the club that makes it, if it does (N5). */
export function limitRefusal(
	state: MarketState,
	offer: PlayerNegotiation,
	contract: PlayerContract,
): Rejected | null {
	const club: ClubFinances | null = clubFinances(state, offer.from);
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
function askPlayer(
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

/** A free agent says whether he will think about it (D2). */
function askFreeAgent(
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
	contract: PlayerContract,
): MarketStep {
	const decision = decide(state, player, offer);
	if (decision?.answer !== "accept")
		return askPlayer(state, player, offer, contract);
	const { components } = decision;
	return {
		career: keepNegotiation(state.career, { ...offer, status: "interested" }),
		facts: [answered(offer, "player", "interested", { components })],
	};
}

/** The user will answer for their club; the player says what he wants (N3). */
function askUser(
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
): MarketStep {
	const decision = decide(state, player, offer);
	const { answer = "reject", ...details } = decision ?? {};
	return {
		career: keepNegotiation(state.career, { ...offer, status: "received" }),
		facts: [answered(offer, "player", answer, details)],
	};
}

/** What the offer is, from whose player he is and what it pays. */
function kindOf(
	player: MarketPlayer,
	{ from, fee }: ClubOffer,
	buyout: number | null,
): MarketOfferKind {
	if (player.team === null) return "sign";
	if (player.team === from) return "renew";
	return buyout !== null && fee >= buyout ? "buyout" : "transfer";
}

/** The offer's place among the ones of its window: its id and its round. */
function nextRound(state: MarketState, { from, player }: ClubOffer) {
	const { season, career, day } = state;
	const league = leagueOf(state, from);
	const window = lastWindow(
		seasonWindows(season).filter((own) => own.league === league),
		day,
	);
	const offerId = `market-${season.year}-${window}-${from}-${player}`;
	const previous = career.market.negotiations.find(
		(offer) => offer.offerId === offerId,
	);
	return { offerId, window, previous, round: (previous?.round ?? 0) + 1 };
}

/** What the rules of the market say of an offer before its money. */
function forbidden(
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
): Rejected | null {
	const { career, season, day } = state;
	const { kind, from, to, years, fee } = offer;
	const contract = contractOf(state, player.id);
	if (kind === "sign" || kind === "renew") {
		if (fee > 0) return reject("invalid-command", { path: "fee" });
	} else if (termsOf(state, player).price === null)
		// Without a contract in force, his club has nothing to sell (#1618).
		return reject("wrong-action");
	if (kind === "renew") {
		const paid = career.market.negotiations.some(
			(other) =>
				"player" in other &&
				other.player === player.id &&
				other.kind === "buyout" &&
				awaitsAnswer(other),
		);
		// Nor can his club dodge a clause already paid (N2).
		if (paid || (contract && season.year + years - 1 < contract.untilSeason))
			return reject("wrong-action");
	}
	const action = kind;
	const clubs = to === null ? [from] : [from, to];
	return canTrade(season, action, clubs, day) ? null : reject("window-closed");
}

/**
 * Makes an offer of any club, or the next round of the one it had in the
 * window. A fee that reaches the clause pays exactly the clause.
 */
export function sendOffer(
	state: MarketState,
	proposal: ClubOffer,
): MarketOutcome {
	const player = playerIn(state, proposal.player);
	if (!player || (player.team && !state.season.graph.teams.has(player.team)))
		return reject("wrong-action");
	const { offerId, window, previous, round } = nextRound(state, proposal);
	if (previous?.status === "received") return reject("wrong-action");
	if (previous?.status === "over" || round > MAX_ROUNDS)
		return reject("negotiation-over");
	const { buyout } = termsOf(state, player);
	const { from, fee, salary, years } = proposal;
	const offer: PlayerNegotiation = {
		offerId,
		from,
		to: player.team,
		player: player.id,
		kind: kindOf(player, proposal, buyout),
		round,
		fee: buyout === null ? fee : min(fee, buyout),
		salary,
		years,
		season: state.season.year,
		window,
		status: "open",
	};
	const refusal = forbidden(state, player, offer);
	if (refusal) return refusal;
	const contract = contractFor(state, player, from, offer);
	const over = limitRefusal(state, offer, contract);
	if (over) return over;
	const { career, facts } = answerTo(state, player, offer, contract);
	return { ok: true, career, facts: [madeFact(offer, contract), ...facts] };
}

function answerTo(
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
	contract: PlayerContract,
): MarketStep {
	if (offer.kind === "sign")
		return askFreeAgent(state, player, offer, contract);
	if (offer.kind !== "renew" && isUsers(state.career, offer.to))
		return askUser(state, player, offer);
	return resolveOffer(state, player, offer);
}

export const madeFact = (
	{
		offerId,
		from,
		to,
		player,
		kind,
		round,
		fee,
		salary,
		years,
	}: PlayerNegotiation,
	{ buyout = 0 }: PlayerContract,
): Emitted => ({
	type: "market.offerMade",
	offerId,
	from,
	to,
	player,
	kind,
	round,
	fee,
	salary,
	years,
	buyout,
});
