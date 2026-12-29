import type { Emitted } from "../server/dispatcher";
import type { Career } from "./career";
import { awaitsAnswer } from "./market-budget";
import type { MarketStep } from "./market-deals";
import { everyone, isUsers } from "./market-people";

// What the career keeps of the AI clubs' business (#1619). A negotiation in
// which the user has no part and no rival is told only if it is signed, by its
// last offer, the player's yes and the deal; and it leaves the state with it.
// An offer that waits for another day is told on its own: it may be signed then.

/** The players in whom the user has a part, before or after the round. */
function usersBusiness(careers: readonly Career[]) {
	const players = new Set<string>();
	for (const career of careers) {
		const { season } = career.season;
		for (const { id, team } of season ? everyone(season) : [])
			if (isUsers(career, team)) players.add(id);
		for (const offer of career.market.negotiations)
			if ("player" in offer && !offer.lost && isUsers(career, offer.from))
				players.add(offer.player);
	}
	return players;
}

type Offers = ReadonlyMap<unknown, Emitted>;

/** The last fact of each offer that `matches`, by the offer's id. */
const lastOf = (
	facts: readonly Emitted[],
	matches: (fact: Emitted) => boolean,
): Offers =>
	new Map(facts.filter(matches).map((fact) => [fact.offerId, fact] as const));

const isMade = ({ type }: Emitted) => type === "market.offerMade";
const isPlayersYes = ({ type, by, answer }: Emitted) =>
	type === "market.offerAnswered" && by === "player" && answer === "accept";

/** The player of each offer of the round, or null in one for the staff. */
function playersOf(careers: readonly Career[], facts: readonly Emitted[]) {
	const players = new Map<unknown, unknown>();
	for (const { market } of careers)
		for (const offer of market.negotiations)
			players.set(offer.offerId, "player" in offer ? offer.player : null);
	for (const fact of facts.filter(isMade))
		players.set(fact.offerId, fact.player ?? null);
	return players;
}

/**
 * `step`, from `before`, without what nobody has to know. A renewal is one
 * fact, which takes the club's reasons with it: there are hundreds a year.
 * The refused offers of a club stay until its window `closes`, as they count
 * for its rounds (P3).
 */
export function hush(
	before: Career,
	{ career, facts }: MarketStep,
	closes: (club: string) => boolean = () => false,
): MarketStep {
	if (career === before) return { career, facts };
	const loud = usersBusiness([before, career]);
	const players = playersOf([before, career], facts);
	const isQuiet = (offerId: unknown) => {
		const player = players.get(offerId);
		return typeof player === "string" && !loud.has(player);
	};
	const made = lastOf(facts, isMade);
	const signed = lastOf(facts, isPlayersYes);
	const renewals = new Map(
		[...made.values()]
			.filter(({ kind, offerId }) => kind === "renew" && isQuiet(offerId))
			.map((offer) => [offer.player, offer]),
	);
	const waiting = new Set<unknown>(
		career.market.negotiations
			.filter(awaitsAnswer)
			.map(({ offerId }) => offerId),
	);
	const isTold = (fact: Emitted) => {
		const { offerId } = fact;
		if (offerId === undefined || !isQuiet(offerId)) return true;
		const renews = made.get(offerId)?.kind === "renew";
		if (renews) return false;
		return signed.has(offerId)
			? made.get(offerId) === fact || signed.get(offerId) === fact
			: waiting.has(offerId) && made.get(offerId) === fact;
	};
	const withReasons = (fact: Emitted): Emitted => {
		const decision =
			fact.type === "contract.renewed" && renewals.get(fact.player)?.decision;
		return decision ? { ...fact, decision } : fact;
	};
	const { market } = career;
	return {
		career: {
			...career,
			market: {
				...market,
				negotiations: market.negotiations.filter(
					(offer) =>
						awaitsAnswer(offer) ||
						!isQuiet(offer.offerId) ||
						!(offer.signed || closes(offer.from)),
				),
			},
		},
		facts: facts.filter(isTold).map(withReasons),
	};
}
