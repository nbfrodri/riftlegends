import {
	type ClubDecision,
	type DirectorAtWork,
	MAX_ROUNDS,
	type MarketNegotiation,
	type MarketOfferKind,
	type MarketTerms,
	type PlayerContract,
} from "@rift-legends/contracts";
import { min } from "../math/int";
import type { Emitted } from "../server/dispatcher";
import { reject } from "../server/reject";
import type { Career } from "./career";
import { signingRefusal } from "./dilemmas/signings";
import {
	answered,
	askPlayer,
	decide,
	keepNegotiation,
	limitRefusal,
	type Rejected,
	resolveOffer,
	termsOf,
} from "./market-answers";
import { canTrade, lastWindow, seasonWindows } from "./market-calendar";
import { isClausePaid, lossRefusal } from "./market-cover";
import type { MarketStep, PlayerNegotiation } from "./market-deals";
import {
	contractFor,
	contractOf,
	isUsers,
	leagueOf,
	type MarketPlayer,
	type MarketState,
	offerIdOf,
	playerIn,
} from "./market-people";

// How a club makes an offer for a player, or its next round (plan 17, N1 to
// N3; #1617). The rules are the same for the user's clubs and the AI's. Whoever
// has to answer does it at once, except the user for their own club and a free
// agent, who chooses on the next market day.

export type MarketOutcome = ({ readonly ok: true } & MarketStep) | Rejected;

/** What a club puts on the table for one of the season's players. */
export interface ClubOffer extends MarketTerms {
	readonly from: string;
	readonly player: PlayerContract["player"];
	/** Why an AI club makes it, which the fact tells. */
	readonly decision?: ClubDecision;
	/** Who makes it for the user, if not them (plan 30, D4). */
	readonly director?: DirectorAtWork;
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
export function askUser(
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

/**
 * The negotiation of `from` with a person in its window: its id and how it
 * stands. They have only one, as a player or as staff. If they signed for
 * another club, it starts again with that one.
 */
export function talksIn(state: MarketState, from: string, person: string) {
	const { season, career, day } = state;
	const league = leagueOf(state, from);
	const window = lastWindow(
		seasonWindows(season).filter((own) => own.league === league),
		day,
	);
	const offerId = offerIdOf(season.year, window, from, person);
	const previous = career.market.negotiations.find(
		(offer) => offer.offerId === offerId && !offer.lost,
	);
	return { offerId, window, previous };
}

/**
 * The offer's place among the ones of its window: its id and its round. There
 * is no next round while the user has to answer it, nor after a deal or the last
 * one (P3), which can leave a free person still to choose.
 */
export function nextRound(state: MarketState, from: string, person: string) {
	const { offerId, window, previous } = talksIn(state, from, person);
	const round = (previous?.round ?? 0) + 1;
	if (previous?.status === "received") return reject("wrong-action");
	if (previous?.status === "over" || round > MAX_ROUNDS)
		return reject("negotiation-over");
	return { ok: true as const, offerId, window, round };
}

/**
 * Whether a renewal for `years` is too short, of a player or of the staff: it
 * lasts at least what the contract has left, and one that ends this season has
 * to go on after it (R1).
 */
export const isShortRenewal = (
	{ year }: MarketState["season"],
	years: number,
	contract: Career["contracts"][number] | undefined,
) => {
	const until = year + years - 1;
	const left = contract?.untilSeason ?? 0;
	return until < left || (until === year && left === year);
};

/** Whoever has a contract in force as staff does not play (plan 30, #1804). */
export const worksUnderContract = (
	{ career, season }: MarketState,
	player: string,
) =>
	career.contracts.some(
		(contract) =>
			"staff" in contract &&
			String(contract.staff) === player &&
			contract.untilSeason >= season.year,
	);

/** What the rules say of an offer before its money; `price` is his club's. */
function forbidden(
	state: MarketState,
	player: MarketPlayer,
	offer: PlayerNegotiation,
	price: number | null,
): Rejected | null {
	const { career, season, day } = state;
	const { kind, from, to, years, fee } = offer;
	const contract = contractOf(state, player.id);
	if (worksUnderContract(state, player.id))
		return reject("invalid-command", { path: "player" });
	if (kind === "sign" || kind === "renew") {
		if (fee > 0) return reject("invalid-command", { path: "fee" });
	} else if (price === null)
		// Without a contract in force, his club has nothing to sell: only in a
		// career from before contracts ended, until its next preseason.
		return reject("wrong-action");
	if (kind === "renew") {
		// Nor can his club dodge a clause already paid (N2).
		if (isClausePaid(career, player.id)) return reject("wrong-action");
		if (isShortRenewal(season, years, contract))
			return reject("invalid-command", { path: "years" });
	}
	const action = kind;
	const clubs = to === null ? [from] : [from, to];
	return canTrade(season, action, clubs, day)
		? (signingRefusal(state, offer) ?? lossRefusal(state, player, from))
		: reject("window-closed");
}

/** An offer as it would be sent now, and why it cannot be, if so. */
export interface DraftOffer<
	N extends MarketNegotiation,
	C extends Career["contracts"][number],
> {
	readonly ok: true;
	readonly offer: N;
	readonly contract: C;
	readonly refusal: Rejected | null;
}

/**
 * The offer `proposal` makes, or why there is none. The command sends it and
 * the quote shows it, so both follow the same rules (Q6). A fee that reaches
 * the clause pays exactly the clause.
 */
export function draftOffer(
	state: MarketState,
	proposal: ClubOffer,
):
	| (DraftOffer<PlayerNegotiation, PlayerContract> & {
			readonly player: MarketPlayer;
	  })
	| Rejected {
	const player = playerIn(state, proposal.player);
	if (!player || (player.team && !state.season.graph.teams.has(player.team)))
		return reject("wrong-action");
	const next = nextRound(state, proposal.from, proposal.player);
	if (!next.ok) return next;
	const { offerId, window, round } = next;
	const { buyout, price } = termsOf(state, player);
	const { from, fee, salary, years, director } = proposal;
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
		...(director && { director }),
	};
	const contract = contractFor(state, player, from, offer);
	const refusal =
		forbidden(state, player, offer, price) ??
		limitRefusal(state, offer, contract);
	return { ok: true, player, offer, contract, refusal };
}

/** Makes an offer of any club, or the next round of the one in the window. */
export function sendOffer(
	state: MarketState,
	proposal: ClubOffer,
): MarketOutcome {
	const draft = draftOffer(state, proposal);
	if (!draft.ok) return draft;
	const { player, offer, contract, refusal } = draft;
	if (refusal) return refusal;
	const { career, facts } = answerTo(state, player, offer, contract);
	const { decision } = proposal;
	const made = { ...madeFact(offer, contract), ...(decision && { decision }) };
	return { ok: true, career, facts: [made, ...facts] };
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
	return resolveOffer(state, player, offer, contract);
}

export const madeFact = (
	{
		offerId,
		from,
		to,
		kind,
		round,
		fee,
		salary,
		years,
		director,
		...offer
	}: MarketNegotiation,
	{ buyout = 0 }: Career["contracts"][number],
): Emitted => ({
	type: "market.offerMade",
	offerId,
	from,
	to,
	...("player" in offer
		? { player: offer.player }
		: { staff: offer.staff, post: offer.post }),
	kind,
	round,
	fee,
	salary,
	years,
	buyout,
	...(director && { director }),
});
