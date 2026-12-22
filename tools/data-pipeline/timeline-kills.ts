import type { RealProPlays } from "@rift-legends/contracts/real-pro-plays";
import type { RealTimelines } from "@rift-legends/contracts/real-timelines";
import { spreeBounty } from "../../packages/core/pipeline.ts";
import { bp, roleOf, type roles } from "./timeline-stats.ts";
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
