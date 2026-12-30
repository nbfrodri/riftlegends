import type { ManagerProfile } from "@rift-legends/contracts";
import { leagueFinances } from "../content/league-finances";
import type { Career } from "./career";
import { toldAgainst } from "./market-comparison";
import { awaitedBy } from "./market-cover";
import { expireOffers, type MarketStep } from "./market-deals";
import { chooseClub, on } from "./market-free-agents";
import { signLastResort } from "./market-last-resort";
import {
	type Need,
	type Parting,
	partings,
	releaseFewest,
} from "./market-partings";
import { leagueOf, type MarketState, playerIn } from "./market-people";
import { purseFor } from "./market-pursuit";
import { type Day, shortlist, waitingFor } from "./market-shortlist";
import { type Gap, profileOf, squadsOf } from "./market-squads";
import { pursue } from "./market-talks";

// How an AI club fills a vacancy on the last day it can sign (plan 17, M2 and
// W5; plan 52, K2; #1742, #1763).

const today = (career: Career, { day, beyondSlots }: Day): MarketState => ({
	...on(career, day),
	beyondSlots,
});

/** Signs the best player it can for a vacancy, today (W5). */
function fill(
	start: Career,
	round: Day,
	club: string,
	gap: Gap,
	others: number,
): MarketStep {
	const at = (career: Career) => today(career, round);
	const state = at(start);
	const squad = squadsOf(state).clubs.get(club);
	const purse = purseFor(state, club, others);
	if (!squad || !purse) return { career: start, facts: [] };
	let career = start;
	const facts = [];
	for (const target of shortlist(state, round, squad, gap, purse)) {
		const talks = pursue(at(career), target, purse);
		career = talks.career;
		facts.push(...talks.facts);
		const now = at(career);
		const player = playerIn(now, target.player.id);
		if (player?.team === null && talks.won) {
			const chosen = chooseClub(
				now,
				player,
				waitingFor(career, player.id).filter((offer) => "player" in offer),
			);
			career = chosen.career;
			facts.push(...chosen.facts);
		}
		if (playerIn(at(career), target.player.id)?.team === club) break;
	}
	return { career, facts };
}

const hasSomeone = (career: Career, { day }: Day, club: string, gap: Gap) =>
	squadsOf(on(career, day)).clubs.get(club)?.starters.has(gap.role) === true;

/**
 * What each player the club would sign for a vacancy costs it at least, keeping
 * the minimum wage for `others`, if everyone in `order` left for nothing.
 */
function costsOf(
	state: MarketState,
	round: Day,
	club: string,
	gap: Gap,
	others: number,
	order: readonly Parting[],
): Need[] {
	const squad = squadsOf(state).clubs.get(club);
	const purse = purseFor(state, club, others);
	if (!squad || !purse) return [];
	const owed = order.reduce((sum, parting) => sum + parting.owed, 0);
	const ample = {
		...purse,
		wages: purse.wages + owed,
		rosterSpots: purse.rosterSpots + order.length,
	};
	const kept = others * leagueFinances(leagueOf(state, club)).minimumSalary;
	return shortlist(state, round, squad, gap, ample).map(({ salary, fee }) => ({
		wages: salary + kept,
		transfers: fee,
	}));
}

/**
 * Fills a vacancy and, if the club can pay nobody, releases the fewest
 * substitutes that let it, those it misses least among equals (plan 52, K2). If
 * it still cannot, none leaves.
 */
function fillReleasing(
	start: Career,
	round: Day,
	club: string,
	gap: Gap,
	others: number,
): MarketStep {
	const isFilled = (career: Career) => hasSomeone(career, round, club, gap);
	const paid = fill(start, round, club, gap, others);
	if (isFilled(paid.career)) return paid;
	const state = today(start, round);
	const costs = costsOf(state, round, club, gap, others, partings(state, club));
	const releasing = (profile?: ManagerProfile) =>
		releaseFewest(
			state,
			club,
			partings(state, club, profile),
			costs,
			(gone) => {
				const signed = fill(gone.career, round, club, gap, others);
				return isFilled(signed.career)
					? { ...signed, facts: [...gone.facts, ...signed.facts] }
					: null;
			},
		);
	const filled = releasing();
	return filled
		? toldAgainst(filled, releasing("steady"), profileOf(state, club))
		: paid;
}

/**
 * Fills a vacancy today, whatever it takes (M2). The club waits no longer for
 * whoever has not answered it, which leaves it that money, signs one import
 * too many if nobody else will come and, in the end, whoever is left.
 */
export function fillAtLast(
	start: Career,
	round: Day,
	club: string,
	gap: Gap,
	others: number,
): MarketStep {
	const isAwaited = awaitedBy(on(start, round.day), club, gap.role);
	const over = expireOffers(start, isAwaited);
	for (const beyondSlots of [false, true]) {
		const day = { ...round, beyondSlots };
		const filled = fillReleasing(over.career, day, club, gap, others);
		if (hasSomeone(filled.career, round, club, gap))
			return { ...filled, facts: [...over.facts, ...filled.facts] };
	}
	const last = signLastResort(on(over.career, round.day), club, gap.role);
	return { career: last.career, facts: [...over.facts, ...last.facts] };
}
