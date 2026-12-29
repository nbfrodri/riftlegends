import type { RealProPlays } from "@rift-legends/contracts/real-pro-plays";
import { fightsOf, levelAt, roleOf, teamOf } from "./timeline-stats.ts";
import { zoneAt } from "./timeline-zones.ts";
import type { GameDigest, Kill } from "./timelines.ts";

// Invades of plan 45, E5 (#1399). The user approved on 13-12 that the
// simulation's invades are the lone kills in the victim's own jungle from
// 2:00 to 14:00, and the level-1 plays of minutes 1 and 2; the kills of the
// early fights in a jungle count for K69 on their own.

type Invades = RealProPlays["invades"];

const from = 2 * 60;
const laningEnd = 14 * 60;

const noRoles = () => ({ top: 0, jungle: 0, mid: 0, bot: 0, support: 0 });

/** Whether a kill fell in its victim's own jungle. */
const inOwnJungle = ([, victim, , , x, y]: Kill) =>
	zoneAt(x, y).startsWith(`jungle-${teamOf(victim) === 100 ? "blue" : "red"}-`);

function countLevelOne(game: GameDigest, level1: Invades["level1"]) {
	const atLevel1 = game.deaths.filter(
		([second, pid]) => levelAt(game, pid, second) === 1,
	);
	for (const [, pid] of atLevel1) level1.victims[roleOf(pid)] += 1;
	if (atLevel1.length > 0) level1.games += 1;
}

/** The pro invades (E5): lone kills in the victim's jungle and level-1 deaths. */
export function invades(games: readonly GameDigest[]): Invades {
	const minutes = Array.from({ length: (laningEnd - from) / 60 }, () => 0);
	const victims = noRoles();
	const killers = noRoles();
	const level1 = { victims: noRoles(), games: 0 };
	for (const game of games) {
		const lone = new Set(
			fightsOf(game.deaths)
				.filter((moment) => moment.length === 1)
				.map(([[second, pid] = [0, 0]]) => `${second}:${pid}`),
		);
		for (const kill of game.kills) {
			const [second, victim, killer] = kill;
			if (second < from || second >= laningEnd) continue;
			if (!lone.has(`${second}:${victim}`) || !inOwnJungle(kill)) continue;
			const minute = Math.floor((second - from) / 60);
			minutes[minute] = (minutes[minute] ?? 0) + 1;
			victims[roleOf(victim)] += 1;
			if (killer > 0) killers[roleOf(killer)] += 1;
		}
		countLevelOne(game, level1);
	}
	return { minutes, victims, killers, level1 };
}
