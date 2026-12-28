import type {
	ClubDecision,
	ManagerProfile,
	PlayerContract,
} from "@rift-legends/contracts";
import { rankOptions, toldDecision } from "../club-ai/decide";
import { partingLines } from "../club-ai/signing";
import { limitsLeft } from "../finance/limits";
import { min } from "../math/int";
import type { Emitted } from "../server/dispatcher";
import { clubFinances } from "./market-budget";
import { inTurn, type MarketStep } from "./market-deals";
import { contractOf, type MarketState } from "./market-people";
import { draftRelease, owedOn, releaseFrom } from "./market-release";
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

/** Releases `chosen`, except whoever cannot go. */
export const releaseAll = (
	start: MarketState,
	team: string,
	chosen: readonly Parting[],
): MarketStep =>
	inTurn(start.career, chosen, (career, { player, decision }) => {
		const state = { ...start, career };
		const released = releaseFrom(state, { team, player, decision });
		return released.ok ? released : { career, facts: [] };
	});

/**
 * `step` telling the profile only of those that a neutral manager, who would
 * have done `neutral` instead, would not release.
 */
export function toldAgainst(
	{ career, facts }: MarketStep,
	neutral: MarketStep | null,
): MarketStep {
	const isRelease = ({ type }: Emitted) => type === "contract.released";
	const anyway = new Set(
		neutral?.facts.filter(isRelease).map(({ player }) => player),
	);
	return {
		career,
		facts: facts.map((fact) => {
			if (!isRelease(fact) || !anyway.has(fact.player)) return fact;
			const { points } = fact.decision as ClubDecision;
			return { ...fact, decision: { points } };
		}),
	};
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

const owedTo = (group: readonly Parting[]) =>
	group.reduce((sum, { owed }) => sum + owed, 0);

/**
 * Every group of `size` who are owed from `least` to `most`, those with the
 * first of the `order` before. A squad has at most 20 players, so 15 of them
 * substitutes: 32,767 groups if nobody were ruled out on the way.
 */
function* groupsOf(
	order: readonly Parting[],
	size: number,
	least: number,
	most: number,
): Generator<Parting[]> {
	if (size === 0) yield [];
	else
		for (const [index, first] of order.entries()) {
			const rest = order.slice(index + 1);
			const dearest = [...rest]
				.sort((a, b) => b.owed - a.owed)
				.slice(0, size - 1);
			const { owed } = first;
			if (owed > most || owed + owedTo(dearest) < least) continue;
			for (const others of groupsOf(rest, size - 1, least - owed, most - owed))
				yield [first, ...others];
		}
}

/**
 * Releases the fewest substitutes, the first of the `order` among equals, that
 * leave the club within its limits and it can pay; null if none do.
 */
function releaseFewest(
	state: MarketState,
	team: string,
	order: readonly Parting[],
): MarketStep | null {
	const room = roomOf(state, team);
	if (!room) return null;
	const free = order.filter(
		({ player }) => !draftRelease(state, { team, player }).refusal,
	);
	for (const index of free.keys())
		for (const group of groupsOf(
			free,
			index + 1,
			-room.wages,
			room.transfers,
		)) {
			const step = releaseAll(state, team, group);
			if (!isOver({ ...state, career: step.career }, team)) return step;
		}
	return null;
}

/**
 * Releases the fewest substitutes that leave the club within its limits, which
 * can fall below what it has signed (plan 30, P6). If none do, nobody leaves:
 * its starters stay whatever they cost.
 */
export function trimSquad(state: MarketState, team: string): MarketStep {
	const release = (profile?: ManagerProfile) =>
		releaseFewest(state, team, partings(state, team, profile));
	const trimmed = isOver(state, team) ? release() : null;
	return trimmed
		? toldAgainst(trimmed, release("steady"))
		: { career: state.career, facts: [] };
}
