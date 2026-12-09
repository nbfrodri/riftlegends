import type { RealTimelines } from "@rift-legends/contracts/real-timelines";
import { bp, percentile, spread } from "./timeline-stats.ts";
import type { GameDigest } from "./timelines.ts";

/** Base pace (plan 39, §9; #1220): aggregates only, no game is kept. */
type Base = RealTimelines["base"];

/** Minutes whose towers are counted: 14:00 to 25:59. */
const firstMinute = 14;
const lastMinute = 25;
/** Minutes before which the winner's towers are counted. */
const winnerMinutes = [20, 22, 25] as const;
/** Seconds of the baron buff. */
const buffSeconds = 180;

const per100 = (count: number, games: number) =>
	games ? Math.round((count * 100) / games) : 0;

/**
 * Seconds of the winner's last inhibitor and of the two towers after it,
 * when nothing else (from either team) falls before the nexus; else null.
 * The same games as K45.
 */
export function cleanNexusLine({
	objectives,
	winner,
}: GameDigest): [number, number, number] | null {
	let last = -1;
	objectives.forEach(([, kind, team], index) => {
		if (kind === "inhibitor" && team === winner) last = index;
	});
	const inhibitor = objectives[last];
	if (!inhibitor) return null;
	const [first, second, ...rest] = objectives.slice(last + 1);
	if (!first || !second || rest.length) return null;
	if (
		![first, second].every(
			([, kind, team]) => kind === "tower" && team === winner,
		)
	)
		return null;
	return [inhibitor[0], first[0], second[0]];
}

/** Towers per minute from 14 to 25 and the winner's towers at 20, 22 and 25. */
function laneTowers(games: readonly GameDigest[]): Base["laneTowers"] {
	const minutes = Array.from(
		{ length: lastMinute - firstMinute + 1 },
		(_, index) => {
			const minute = firstMinute + index;
			const reached = games.filter(({ end }) => end >= minute * 60);
			let towers = 0;
			let winners = 0;
			for (const { objectives, winner } of reached)
				for (const [second, kind, team] of objectives) {
					if (kind !== "tower" || Math.floor(second / 60) !== minute) continue;
					towers++;
					if (team === winner) winners++;
				}
			return {
				minute,
				games: reached.length,
				towers100: per100(towers, reached.length),
				winner100: per100(winners, reached.length),
			};
		},
	);
	const winner = winnerMinutes.map((minute) => {
		const counts = games
			.filter(({ end }) => end >= minute * 60)
			.map(
				({ objectives, winner }) =>
					objectives.filter(
						([second, kind, team]) =>
							kind === "tower" && team === winner && second < minute * 60,
					).length,
			)
			.sort((a, b) => a - b);
		return {
			minute,
			games: counts.length,
			p25: percentile(counts, 25),
			p50: percentile(counts, 50),
			p75: percentile(counts, 75),
		};
	}) as Base["laneTowers"]["winner"];
	return { minutes, winner };
}

/** Barons whose team takes an inhibitor, or wins, within the buff. */
function baronSiege(games: readonly GameDigest[]): Base["baron"] {
	let barons = 0;
	let inhibitor = 0;
	let win = 0;
	for (const { objectives, winner, end } of games)
		for (const [taken, kind, team] of objectives) {
			if (kind !== "baron") continue;
			barons++;
			if (
				objectives.some(
					([second, k, taker]) =>
						k === "inhibitor" &&
						taker === team &&
						second > taken &&
						second <= taken + buffSeconds,
				)
			)
				inhibitor++;
			if (team === winner && end <= taken + buffSeconds) win++;
		}
	return {
		barons,
		per100Games: per100(barons, games.length),
		inhibitor,
		inhibitorBp: bp(inhibitor, barons),
		win,
		winBp: bp(win, barons),
	};
}

/** K45's nexus lines by stretch. */
function nexusLine(games: readonly GameDigest[]): Base["nexusLine"] {
	const toFirstTower: number[] = [];
	const toSecondTower: number[] = [];
	const toNexus: number[] = [];
	for (const game of games) {
		const line = cleanNexusLine(game);
		if (!line) continue;
		const [inhibitor, first, second] = line;
		toFirstTower.push(first - inhibitor);
		toSecondTower.push(second - first);
		toNexus.push(game.end - second);
	}
	return {
		toFirstTower: spread(toFirstTower),
		toSecondTower: spread(toSecondTower),
		toNexus: spread(toNexus),
	};
}

/**
 * Lane towers, barons and the nexus line. The winner's first inhibitor needs
 * the death timer, so `aggregate` in `timelines.ts` adds it.
 */
export function baseAggregate(
	games: readonly GameDigest[],
): Omit<Base, "firstInhibitor"> {
	return {
		laneTowers: laneTowers(games),
		baron: baronSiege(games),
		nexusLine: nexusLine(games),
	};
}
