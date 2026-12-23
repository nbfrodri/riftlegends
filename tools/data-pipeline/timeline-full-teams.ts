import type { RealTimelines } from "@rift-legends/contracts/real-timelines";
import { bp, fightsOf, playersUp } from "./timeline-stats.ts";
import { zoneAt } from "./timeline-zones.ts";
import type { GameDigest, TimelineGame } from "./timelines.ts";

// The pros' fights after the lanes (K10, #1898): how many a game has with
// both teams full, league by league, and how many are in the jungle.

type FullTeams = RealTimelines["bands"]["k10"];

/** 14:00, the end of the laning phase. */
const lanesEnd = 14 * 60;
/** 20:00: before it a fight in the jungle is a small one (plan 34, #908). */
const jungleSmallUntil = 20 * 60;

/** The fights of two or more deaths from 14:00, each with where its first one was. */
function fightsAfterLanes(game: GameDigest) {
	return fightsOf(game.deaths).flatMap((deaths) => {
		const [second, victim] = deaths[0] ?? [0, 0];
		if (deaths.length < 2 || second < lanesEnd) return [];
		const kill = game.kills.find(
			([at, who]) => at === second && who === victim,
		);
		const jungle =
			kill !== undefined && zoneAt(kill[4], kill[5]).startsWith("jungle-");
		return [{ second, jungle }];
	});
}

/** Those that start with the ten players up, but for the small ones in the jungle. */
function fullTeamsOf(game: GameDigest) {
	const up = playersUp(game);
	return fightsAfterLanes(game).filter(
		({ second, jungle }) =>
			up(100, second - 1) + up(200, second - 1) === 10 &&
			!(jungle && second < jungleSmallUntil),
	).length;
}

/**
 * By league, the fights with both teams full of its games, added up and
 * squared (for the spread of its mean); and of all the fights of two or more
 * deaths from 14:00, those whose first death is in a jungle quadrant.
 */
export function fullTeams(games: readonly TimelineGame[]): FullTeams {
	const leagues: FullTeams["leagues"] = {};
	for (const { league, digest } of games) {
		const fights = fullTeamsOf(digest);
		const sum = leagues[league] ?? { fights: 0, squares: 0 };
		leagues[league] = {
			fights: sum.fights + fights,
			squares: sum.squares + fights ** 2,
		};
	}
	const all = games.flatMap(({ digest }) => fightsAfterLanes(digest));
	const jungle = all.filter((fight) => fight.jungle).length;
	return {
		leagues: Object.fromEntries(Object.entries(leagues).sort()),
		zones: { fights: all.length, jungle, bp: bp(jungle, all.length) },
	};
}
