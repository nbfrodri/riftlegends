import type { RealProPlays } from "@rift-legends/contracts/real-pro-plays";
import type { RealTimelines } from "@rift-legends/contracts/real-timelines";
import { spreeBounty } from "../../packages/core/pipeline.ts";
import { bp, roleOf, roles } from "./timeline-stats.ts";
import { perGame } from "./timeline-variety.ts";
import type { GameDigest, Kill } from "./timelines.ts";

type Role = (typeof roles)[number];

/**
 * The kills of a game that end a streak the simulation pays (K25). Riot's own
 * `shutdownBounty` is another count: it pays for gold, even with no streak.
 */
function shutdownsOf({ kills }: GameDigest) {
	const streaks = new Map<number, number>();
	let shutdowns = 0;
	for (const [, victim, killer] of kills) {
		if (killer && spreeBounty(streaks.get(victim) ?? 0) > 0) shutdowns++;
		streaks.delete(victim);
		if (killer) streaks.set(killer, (streaks.get(killer) ?? 0) + 1);
	}
	return shutdowns;
}

const isUnassisted = ([, , killer, assists]: Kill) =>
	killer > 0 &&
	assists.length === 0 &&
	(roleOf(killer) === "top" || roleOf(killer) === "mid");

/** K24 and K25: unassisted kills of the tops and mids, and the shutdowns; and who takes the kills. */
export function specialKills(
	games: readonly GameDigest[],
): RealTimelines["kills"] {
	const shutdowns = games.map(shutdownsOf);
	return {
		unassisted: perGame(
			games.map(({ kills }) => kills.filter(isUnassisted).length),
		),
		shutdowns: {
			...perGame(shutdowns),
			withBp: bp(shutdowns.filter((count) => count > 0).length, games.length),
		},
		weights: killerWeights(games),
	};
}

const from = 2 * 60;
const laningEnd = 14 * 60;
const laners: readonly (readonly Role[])[] = [
	["top"],
	["mid"],
	["bot", "support"],
];

/** Kills of a laner by the rival laners of his lane alone, from 2:00 to 14:00: top, mid and bot (#540). */
export function laneKills(
	games: readonly GameDigest[],
): RealProPlays["laneKills"] {
	const kills = games
		.flatMap((game) => game.kills)
		.filter(([second, , killer]) => {
			return killer > 0 && second >= from && second < laningEnd;
		});
	const count = (lane: readonly Role[]) =>
		kills.filter(([, victim, killer, assists]) =>
			[victim, killer, ...assists].every((pid) => lane.includes(roleOf(pid))),
		).length;
	const [top = [], mid = [], bot = []] = laners;
	return [count(top), count(mid), count(bot)];
}

/** Kills so far that share a weight from this count on. */
const mostKills = 7;
const teams = [
	[1, 2, 3, 4, 5],
	[6, 7, 8, 9, 10],
];

/** A teammate when his team takes a kill: his role, his kills so far and if it was his. */
interface Candidate {
	readonly role: Role;
	readonly count: number;
	readonly took: boolean;
}

/** The five candidates of each kill of a game. */
function candidatesOf({ kills }: GameDigest): Candidate[][] {
	const soFar = new Map<number, number>();
	return kills.flatMap(([, , killer]) => {
		if (killer === 0) return [];
		const team = teams.find((pids) => pids.includes(killer)) ?? [];
		const candidates = team.map((pid) => ({
			role: roleOf(pid),
			count: Math.min(soFar.get(pid) ?? 0, mostKills),
			took: pid === killer,
		}));
		soFar.set(killer, (soFar.get(killer) ?? 0) + 1);
		return [candidates];
	});
}

/** Kills taken over the ones the weights expect, by what `key` reads of each candidate. */
function takenOverExpected<K>(
	kills: readonly Candidate[][],
	weight: (candidate: Candidate) => number,
	key: (candidate: Candidate) => K,
) {
	const sums = new Map<K, { taken: number; expected: number }>();
	for (const candidates of kills) {
		const total = candidates.reduce((sum, c) => sum + weight(c), 0);
		for (const candidate of candidates) {
			const sum = sums.get(key(candidate)) ?? { taken: 0, expected: 0 };
			sum.expected += weight(candidate) / total;
			if (candidate.took) sum.taken++;
			sums.set(key(candidate), sum);
		}
	}
	return (of: K) => {
		const { taken, expected } = sums.get(of) ?? { taken: 0, expected: 0 };
		return expected > 0 ? taken / expected : 1;
	};
}

/**
 * What decides who takes a team's kill in the pros (#540): how much more often
 * a player with 0 to 7 or more kills takes the next one than one with none,
 * and each role's part of its share of the kills that is not owed to the kills
 * it already has. Both per 1,000, fitted together: each round corrects them by
 * the kills taken over the ones they expect, and 20 settle them.
 */
export function killerWeights(
	games: readonly GameDigest[],
): RealTimelines["kills"]["weights"] {
	const kills = games.flatMap(candidatesOf);
	const taken = (role: Role) =>
		kills.filter((team) => team.some((c) => c.took && c.role === role)).length;
	const shares = new Map(roles.map((role) => [role, taken(role)]));
	let byRole = new Map(shares);
	let byKills = Array<number>(mostKills + 1).fill(1);
	const weight = ({ role, count }: Candidate) =>
		(byRole.get(role) ?? 0) * (byKills[count] ?? 1);
	for (let round = 0; round < 20; round++) {
		const ofCount = takenOverExpected(kills, weight, (c) => c.count);
		byKills = byKills.map((factor, count) => factor * ofCount(count));
		const ofRole = takenOverExpected(kills, weight, (c) => c.role);
		byRole = new Map(
			[...byRole].map(([role, factor]) => [role, factor * ofRole(role)]),
		);
	}
	const [none = 1] = byKills;
	const scale = kills.length / [...byRole.values()].reduce((a, b) => a + b, 0);
	const part = (role: Role) => {
		const share = shares.get(role) ?? 0;
		return share > 0
			? Math.round((1000 * scale * (byRole.get(role) ?? 0)) / share)
			: 1000;
	};
	return {
		kills: byKills.map((factor) => Math.round((1000 * factor) / none)),
		roles: {
			top: part("top"),
			jungle: part("jungle"),
			mid: part("mid"),
			bot: part("bot"),
			support: part("support"),
		},
	};
}
