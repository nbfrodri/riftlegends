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

/** K24 and K25: unassisted kills of the tops and mids, and the shutdowns. */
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

/** A teammate when his team takes a kill: his kills so far, his role's and if it was his. */
interface Candidate {
	readonly count: number;
	readonly share: number;
	readonly took: boolean;
}

/** The five candidates of each kill of the games. */
function candidatesOf(games: readonly GameDigest[]): Candidate[][] {
	const scored = games.map(({ kills }) =>
		kills.map(([, , killer]) => killer).filter((killer) => killer > 0),
	);
	const all = scored.flat();
	const byRole = new Map(
		roles.map((role) => [role, all.filter((p) => roleOf(p) === role).length]),
	);
	return scored.flatMap((killers) => {
		const soFar = new Map<number, number>();
		return killers.map((killer) => {
			const team = teams.find((pids) => pids.includes(killer)) ?? [];
			const candidates = team.map((pid) => ({
				count: Math.min(soFar.get(pid) ?? 0, mostKills),
				share: byRole.get(roleOf(pid)) ?? 0,
				took: pid === killer,
			}));
			soFar.set(killer, (soFar.get(killer) ?? 0) + 1);
			return candidates;
		});
	});
}

/** The factors corrected once by the kills taken over the ones they expect. */
function corrected(kills: readonly Candidate[][], factors: readonly number[]) {
	const taken = factors.map(() => 0);
	const expected = factors.map(() => 0);
	for (const candidates of kills) {
		const weights = candidates.map((c) => c.share * (factors[c.count] ?? 1));
		const total = weights.reduce((a, b) => a + b, 0);
		for (const [i, { count, took }] of candidates.entries()) {
			expected[count] = (expected[count] ?? 0) + (weights[i] ?? 0) / total;
			taken[count] = (taken[count] ?? 0) + (took ? 1 : 0);
		}
	}
	return factors.map((factor, i) =>
		expected[i] ? (factor * (taken[i] ?? 0)) / expected[i] : factor,
	);
}

/**
 * How much more often a player with 0 to 7 or more kills takes his team's next
 * kill than one of his role with none, per 1,000 (#540). They are the factors
 * under which, with each role's own share of the kills, the players with each
 * count are expected the kills they took; 30 rounds settle them.
 */
export function killerWeights(
	games: readonly GameDigest[],
): RealProPlays["killerWeights"] {
	const kills = candidatesOf(games);
	let factors = Array<number>(mostKills + 1).fill(1);
	for (let round = 0; round < 30; round++) factors = corrected(kills, factors);
	const [none = 1] = factors;
	return factors.map((factor) => Math.round((1000 * factor) / none));
}
