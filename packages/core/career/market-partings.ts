import type { ClubDecision, PlayerContract } from "@rift-legends/contracts";
import { rankOptions, toldDecision } from "../club-ai/decide";
import { partingLines } from "../club-ai/signing";
import { limitsLeft } from "../finance/limits";
import { min } from "../math/int";
import { clubFinances } from "./market-budget";
import { inTurn, type MarketStep } from "./market-deals";
import {
	contractOf,
	type MarketPlayer,
	type MarketState,
} from "./market-people";
import { owedOn, releaseFrom } from "./market-release";
import { profileOf, squadsOf } from "./market-squads";
import { ageOf } from "./market-value";

// Whom an AI club would release to make room (plan 52, K2; #1763): only
// substitutes, by its manager's breakdown.

export interface Parting {
	readonly player: PlayerContract["player"];
	readonly decision: ClubDecision;
}

/** The substitutes of `team`, whoever it misses least first, with its reasons. */
export function partings(state: MarketState, team: string): Parting[] {
	const { clubs, sparesOf } = squadsOf(state);
	const than = clubs.get(team)?.level ?? 0;
	const transferBudget = clubFinances(state, team)?.transferBudget ?? 0;
	const players = new Map<string, MarketPlayer>(
		sparesOf(team).map((spare) => [spare.id, spare]),
	);
	const options = [...players.values()].map((spare) => ({
		id: spare.id,
		lines: partingLines({
			level: spare.level,
			than,
			age: ageOf(state, spare),
			owed: owedOn(state, contractOf(state, spare.id))?.salary ?? 0,
			transferBudget,
		}),
		blocked: [],
	}));
	return rankOptions(options, profileOf(state, team)).flatMap((option) => {
		const player = players.get(option.id)?.id;
		return player ? [{ player, decision: toldDecision(option) }] : [];
	});
}

/** Whether the club is over its squad's size or what it can pay in wages. */
function isOver(state: MarketState, team: string) {
	const finances = clubFinances(state, team);
	if (!finances) return false;
	const { wages, leagueWages, rosterSpots } = limitsLeft(finances);
	return min(rosterSpots, min(wages, leagueWages ?? 0)) < 0;
}

/**
 * Releases substitutes until the club is within its limits, which can fall
 * below what it has signed (plan 30, P6). If that is not enough, none leaves:
 * its starters stay whatever they cost.
 */
export function trimSquad(start: MarketState, team: string): MarketStep {
	const { career } = start;
	const asItIs = { career, facts: [] };
	if (!isOver(start, team)) return asItIs;
	const trimmed = inTurn(career, partings(start, team), (now, parting) => {
		const state = { ...start, career: now };
		const released = isOver(state, team)
			? releaseFrom(state, { team, ...parting })
			: null;
		return released?.ok ? released : { career: now, facts: [] };
	});
	return isOver({ ...start, career: trimmed.career }, team) ? asItIs : trimmed;
}
