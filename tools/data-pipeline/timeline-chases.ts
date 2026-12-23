import type { RealTimelines } from "@rift-legends/contracts/real-timelines";
import {
	bp,
	fightsOf,
	fightWinner,
	playersUp,
	teamOf,
} from "./timeline-stats.ts";
import type { GameDigest } from "./timelines.ts";

// The pros' chases (#1983): from 14:00, a side with two or more players up
// over the other goes after the ones left. How often it kills two or more.

type Chases = RealTimelines["bands"]["k26"]["chases"];

/** 14:00, where the hunts start (plan 45, E2). */
const huntsFrom = 14 * 60;

/** The chases of a game: the winner's lead as each fight starts and the rivals it kills. */
function chasesOf(game: GameDigest) {
	const up = playersUp(game);
	return fightsOf(game.deaths).flatMap((deaths) => {
		const start = deaths[0]?.[0] ?? 0;
		const winner = fightWinner(deaths);
		if (!winner || start < huntsFrom) return [];
		const left = up(winner === 100 ? 200 : 100, start - 1);
		const lead = up(winner, start - 1) - left;
		// With one rival left there is no second to kill.
		if (lead < 2 || left < 2) return [];
		return [
			{
				lead,
				kills: deaths.filter(([, pid]) => teamOf(pid) !== winner).length,
			},
		];
	});
}

/**
 * The fights from 14:00 that start with their winner two players up over the
 * rival, and three or more, with two or more rivals standing: how many there
 * are and how many of them kill two or more.
 */
export function chases(games: readonly GameDigest[]): Chases {
	const all = games.flatMap(chasesOf);
	const share = (own: typeof all) => {
		const more = own.filter(({ kills }) => kills >= 2).length;
		return { fights: own.length, more, bp: bp(more, own.length) };
	};
	return {
		two: share(all.filter(({ lead }) => lead === 2)),
		three: share(all.filter(({ lead }) => lead > 2)),
	};
}
