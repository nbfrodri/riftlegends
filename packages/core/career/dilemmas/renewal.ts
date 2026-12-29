import type { Career } from "../career";
import { everyone, leagueOf, playerIn } from "../market-people";
import { fairSalary, valueIn } from "../market-value";
import { nextRound } from "../negotiation";
import { dayOf } from "../waiting";
import type { Change, Ending } from "./settle";
import type { Promised } from "./state";

// The word of offering somebody to renew (plan 55, P2 and P3; #2088).

/** Whether the user's club can still make `person` an offer in this window. */
export function hasRounds(career: Career, person: string) {
	const { season } = career.season;
	if (!season) return false;
	const state = { career, season, day: dayOf(career.season) };
	return nextRound(state, career.team, person).ok;
}

/** The negotiations with the person of the promise, one for each window. */
const talksOf = ({ market }: Career, { person }: Promised) =>
	market.negotiations.flatMap((offer) =>
		"player" in offer && offer.player === person ? [offer] : [],
	);

/** Whether the club has just offered him to renew for what he is worth (P2). */
function offersFairly({ before, career, promise }: Change) {
	const { season } = before.season;
	if (!season) return false;
	const known = talksOf(before, promise);
	const made = talksOf(career, promise).filter(
		({ kind, from, offerId, round }) =>
			kind === "renew" &&
			from === career.team &&
			!known.some((old) => old.offerId === offerId && old.round === round),
	);
	const state = { career: before, season, day: dayOf(before.season) };
	const player = made[0] && playerIn(state, made[0].player);
	if (!player) return false;
	const league = leagueOf(state, career.team);
	const fair = fairSalary(valueIn(state, player, league), league);
	return made.some(({ salary }) => salary >= fair);
}

/**
 * What became of the person to renew. To retire or to leave by his clause is
 * nobody's fault (P3); to be sold or released is the user's own act.
 */
export function renewalEnding(change: Change): Ending | undefined {
	const { career, season, promise, isPast } = change;
	const { team } = career;
	const person = everyone(season).find(({ id }) => id === promise.person);
	if (!person) return "void";
	if (offersFairly(change)) return "kept";
	if (isPast) return "broken";
	if (person.team === team) return undefined;
	const isPaid = talksOf(career, promise).some(
		({ kind, to, signed }) => kind === "buyout" && to === team && !!signed,
	);
	return isPaid ? "void" : "broken";
}
