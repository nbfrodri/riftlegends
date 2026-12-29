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
import { toldAgainst } from "./market-comparison";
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
const releaseAll = (
	start: MarketState,
	team: string,
	chosen: readonly Parting[],
): MarketStep =>
	inTurn(start.career, chosen, (career, { player, decision }) => {
		const state = { ...start, career };
		const released = releaseFrom(state, { team, player, decision });
		return released.ok ? released : { career, facts: [] };
	});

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

/** What a club would need to have left once its substitutes are gone. */
export interface Need {
	readonly wages: number;
	readonly transfers: number;
}

/**
 * The groups that are tried, one by one, before settling for a search that
 * grows with the substitutes and not with their combinations.
 */
export const MAX_GROUPS = 30;

/**
 * Lets substitutes go in `order`, skipping whoever leaves more than `budget`
 * owed, until `attempt` works, and then keeps whoever turns out not to be
 * needed, those it misses most first. Up to two attempts for each of them.
 */
function releaseInOrder(
	order: readonly Parting[],
	budget: number,
	attempt: (group: readonly Parting[]) => MarketStep | null,
): MarketStep | null {
	let group: Parting[] = [];
	for (const next of order) {
		if (owedTo(group) + next.owed > budget) continue;
		group = [...group, next];
		let done = attempt(group);
		if (!done) continue;
		for (const one of [...group].reverse()) {
			const fewer = group.filter((other) => other !== one);
			const kept = attempt(fewer);
			if (kept) [group, done] = [fewer, kept];
		}
		return done;
	}
	return null;
}

/**
 * Releases the fewest substitutes, the first of the `order` among equals, that
 * the club can pay and leave it any of `needs`; null if none do. `then` says
 * what comes of it, or null if they are not enough. After `MAX_GROUPS` it no
 * longer looks for the fewest: only for a group where nobody is to spare.
 */
export function releaseFewest(
	state: MarketState,
	team: string,
	order: readonly Parting[],
	needs: readonly Need[],
	then: (gone: MarketStep) => MarketStep | null,
): MarketStep | null {
	const room = roomOf(state, team);
	if (!room || !needs.length) return null;
	const free = order.filter(
		({ player }) => !draftRelease(state, { team, player }).refusal,
	);
	const isEnough = (group: readonly Parting[]) => {
		const owed = owedTo(group);
		return needs.some(
			({ wages, transfers }) =>
				room.wages + owed >= wages && room.transfers - owed >= transfers,
		);
	};
	const attempt = (group: readonly Parting[]) =>
		group.length && isEnough(group)
			? then(releaseAll(state, team, group))
			: null;
	const least = needs.map(({ wages }) => wages).reduce(min) - room.wages;
	const fee = needs.map(({ transfers }) => transfers).reduce(min);
	const most = room.transfers - fee;
	let tried = 0;
	for (const index of free.keys())
		for (const group of groupsOf(free, index + 1, least, most)) {
			if (!isEnough(group)) continue;
			if (tried === MAX_GROUPS)
				return releaseInOrder(free, room.transfers, attempt);
			tried += 1;
			const done = attempt(group);
			if (done) return done;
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
		releaseFewest(
			state,
			team,
			partings(state, team, profile),
			[{ wages: 0, transfers: 0 }],
			(gone) => (isOver({ ...state, career: gone.career }, team) ? null : gone),
		);
	const trimmed = isOver(state, team) ? release() : null;
	return trimmed
		? toldAgainst(trimmed, release("steady"), profileOf(state, team))
		: { career: state.career, facts: [] };
}
