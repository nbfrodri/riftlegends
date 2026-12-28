import type {
	ClubDecision,
	ManagerProfile,
	PlayerContract,
} from "@rift-legends/contracts";
import { rankOptions, toldDecision } from "../club-ai/decide";
import { partingLines } from "../club-ai/signing";
import { limitsLeft } from "../finance/limits";
import { min } from "../math/int";
import { clubFinances } from "./market-budget";
import { inTurn, type MarketStep } from "./market-deals";
import { contractOf, type MarketState } from "./market-people";
import { owedOn, releaseFrom } from "./market-release";
import { profileOf, squadsOf } from "./market-squads";
import { ageOf } from "./market-value";

// Whom an AI club would release to make room (plan 52, K2; #1763): only
// substitutes, by its manager's breakdown.

export interface Parting {
	readonly player: PlayerContract["player"];
	/** This season's wage, which he is paid to go and the club then saves. */
	readonly owed: number;
	readonly decision: ClubDecision;
}

/** The substitutes of `team`, whoever it misses least first, with its reasons. */
export function partings(
	state: MarketState,
	team: string,
	profile: ManagerProfile = profileOf(state, team),
): Parting[] {
	const { clubs, sparesOf } = squadsOf(state);
	const than = clubs.get(team)?.level ?? 0;
	const transferBudget = clubFinances(state, team)?.transferBudget ?? 0;
	const spares = new Map(
		sparesOf(team).map((spare) => {
			const owed = owedOn(state, contractOf(state, spare.id))?.salary ?? 0;
			return [spare.id as string, { spare, owed }] as const;
		}),
	);
	const options = [...spares].map(([id, { spare, owed }]) => ({
		id,
		lines: partingLines({
			level: spare.level,
			than,
			age: ageOf(state, spare),
			owed,
			transferBudget,
		}),
		blocked: [],
	}));
	return rankOptions(options, profile).flatMap((option) => {
		const { spare, owed } = spares.get(option.id) ?? {};
		return spare && owed !== undefined
			? [{ player: spare.id, owed, decision: toldDecision(option) }]
			: [];
	});
}

/**
 * Releases `chosen`, except whoever cannot go. The profile is only told of
 * those a neutral manager, who would release `neutral`, would have kept.
 */
export function releaseAll(
	start: MarketState,
	team: string,
	chosen: readonly Parting[],
	neutral: readonly Parting[],
): MarketStep {
	const anyway = new Set(neutral.map(({ player }) => player));
	return inTurn(start.career, chosen, (career, { player, decision }) => {
		const { points } = decision;
		const released = releaseFrom(
			{ ...start, career },
			{ team, player, decision: anyway.has(player) ? { points } : decision },
		);
		return released.ok ? released : { career, facts: [] };
	});
}

/** What the club can still commit; below zero, it is over that limit. */
function roomOf(state: MarketState, team: string) {
	const finances = clubFinances(state, team);
	if (!finances) return null;
	const { transfers, wages, leagueWages, rosterSpots } = limitsLeft(finances);
	return { transfers, wages: min(wages, leagueWages ?? wages), rosterSpots };
}

/** Whether the club is over its squad's size or what it can pay in wages. */
function isOver(state: MarketState, team: string) {
	const room = roomOf(state, team);
	return room !== null && min(room.rosterSpots, room.wages) < 0;
}

/** Every group of `size`, those with the first of the `order` before. */
function* groupsOf(
	order: readonly Parting[],
	size: number,
): Generator<Parting[]> {
	if (size === 0) yield [];
	else
		for (const [index, first] of order.entries())
			for (const others of groupsOf(order.slice(index + 1), size - 1))
				yield [first, ...others];
}

/**
 * The fewest substitutes, the first of the `order` among equals, whose going
 * leaves the club within its limits and whom it can pay; null if none do.
 */
function fewest(
	state: MarketState,
	team: string,
	order: readonly Parting[],
): readonly Parting[] | null {
	const room = roomOf(state, team);
	if (!room) return null;
	for (const index of order.keys())
		for (const group of groupsOf(order, index + 1)) {
			const owed = group.reduce((sum, parting) => sum + parting.owed, 0);
			// Cheap to rule out: most groups do not even add up.
			if (owed > room.transfers || room.wages + owed < 0) continue;
			const { career } = releaseAll(state, team, group, []);
			if (!isOver({ ...state, career }, team)) return group;
		}
	return null;
}

/**
 * Releases the fewest substitutes that leave the club within its limits, which
 * can fall below what it has signed (plan 30, P6). If none do, nobody leaves:
 * its starters stay whatever they cost.
 */
export function trimSquad(state: MarketState, team: string): MarketStep {
	const chosen = isOver(state, team)
		? fewest(state, team, partings(state, team))
		: null;
	if (!chosen) return { career: state.career, facts: [] };
	const neutral = fewest(state, team, partings(state, team, "steady"));
	return releaseAll(state, team, chosen, neutral ?? []);
}
