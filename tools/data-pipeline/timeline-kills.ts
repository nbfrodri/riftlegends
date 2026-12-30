import type { RealProPlays } from "@rift-legends/contracts/real-pro-plays";
import type { RealTimelines } from "@rift-legends/contracts/real-timelines";
import { killerWeights, spreeBounty } from "../../packages/core/pipeline.ts";
import {
	bp,
	deathSeconds,
	levelAt,
	roleOf,
	type roles,
	teamOf,
} from "./timeline-stats.ts";
import { perGame } from "./timeline-variety.ts";
import type { GameDigest, Kill } from "./timelines.ts";

type Role = (typeof roles)[number];

const teams = [
	[1, 2, 3, 4, 5],
	[6, 7, 8, 9, 10],
];

/**
 * The kills of a game that end a streak the simulation pays (K25), and its
 * longest streak (K27). Riot's own `shutdownBounty` is another count: it pays
 * for gold, even with no streak.
 */
function streaksOf({ kills }: GameDigest) {
	const streaks = new Map<number, number>();
	let shutdowns = 0;
	let longest = 0;
	for (const [, victim, killer] of kills) {
		if (killer && spreeBounty(streaks.get(victim) ?? 0) > 0) shutdowns++;
		streaks.delete(victim);
		if (!killer) continue;
		const streak = (streaks.get(killer) ?? 0) + 1;
		streaks.set(killer, streak);
		longest = Math.max(longest, streak);
	}
	return { shutdowns, longest };
}

/**
 * The aces of a game by the simulation's rule (K26, `match/aces.ts`): the
 * kills by a rival that leave the five of a side dead at their second. The
 * digest has no respawns, so each death lasts what the simulation's death
 * timer gives its victim's level.
 */
function acesOf(game: GameDigest) {
	const until = new Map<number, number>();
	let aces = 0;
	for (const [second, victim, killer] of game.kills) {
		const level = levelAt(game, victim, second);
		until.set(victim, second + deathSeconds(level, second));
		if (!killer || teamOf(killer) === teamOf(victim)) continue;
		const five = teams.find((pids) => pids.includes(victim)) ?? [];
		if (five.every((pid) => (until.get(pid) ?? 0) > second)) aces++;
	}
	return aces;
}

const isUnassisted = ([, , killer, assists]: Kill) =>
	killer > 0 &&
	assists.length === 0 &&
	(roleOf(killer) === "top" || roleOf(killer) === "mid");

/** K24 to K27: unassisted kills of the tops and mids, shutdowns, aces and streaks; and who takes the kills. */
export function specialKills(
	games: readonly GameDigest[],
): RealTimelines["kills"] {
	const streaks = games.map(streaksOf);
	const shutdowns = streaks.map((game) => game.shutdowns);
	const aces = games.map(acesOf);
	const share = (counts: readonly number[], least: number) =>
		bp(counts.filter((count) => count >= least).length, games.length);
	const longest = streaks.map((game) => game.longest);
	const weights = killerWeights(
		games.map(({ kills }) => kills.map(([, , killer]) => killer)),
	);
	const part = (role: Role) => Math.round(weights.shares[role] * 10_000);
	return {
		unassisted: perGame(
			games.map(({ kills }) => kills.filter(isUnassisted).length),
		),
		shutdowns: {
			...perGame(shutdowns),
			withBp: share(shutdowns, 1),
		},
		aces: {
			games: games.length,
			total: aces.reduce((sum, count) => sum + count, 0),
			withBp: share(aces, 1),
		},
		streaks: {
			games: games.length,
			fiveBp: share(longest, 5),
			sevenBp: share(longest, 7),
		},
		weights: {
			kills: weights.kills.map(Math.round),
			shares: {
				top: part("top"),
				jungle: part("jungle"),
				mid: part("mid"),
				bot: part("bot"),
				support: part("support"),
			},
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

/** The lane whose laners alone took part in a kill, from 2:00 to 14:00; -1 for none. */
function killLane([second, victim, killer, assists]: Kill) {
	if (killer === 0 || second < from || second >= laningEnd) return -1;
	return laners.findIndex((lane) =>
		[victim, killer, ...assists].every((pid) => lane.includes(roleOf(pid))),
	);
}

/** Whether a laner fell to the rival laners of his lane alone, from 2:00 to 14:00 (#540). */
export const isLaneKill = (kill: Kill) => killLane(kill) >= 0;

/** The lane kills of top, mid and bot (#540). */
export function laneKills(
	games: readonly GameDigest[],
): RealProPlays["laneKills"] {
	const lanes = games.flatMap((game) => game.kills.map(killLane));
	const count = (lane: number) => lanes.filter((each) => each === lane).length;
	return [count(0), count(1), count(2)];
}
