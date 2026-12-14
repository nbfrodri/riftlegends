import type { RealProPlays } from "@rift-legends/contracts/real-pro-plays";
import type { RealTimelines } from "@rift-legends/contracts/real-timelines";
import { bp, fightsOf, roles, teamOf } from "./timeline-stats.ts";
import { isGank, isRoam } from "./timeline-variety.ts";
import type { GameDigest, Kill } from "./timelines.ts";

// The trades of the ganks (#1535). In the pros, 45 % of the gank kills fall
// in a moment with more deaths: the jungler finds a second kill, the other
// side answers, or both. The simulation draws each gank's moment from these
// counts, and the early fights leave those moments to the ganks. The moments
// with a roam kill (39 %) are the roams' (E6, user 14-12): the trades count
// only the others.

type GankTrades = RealProPlays["gankTrades"];

/** Deaths of one side a score counts up to: a respawn inside a moment is left out. */
const most = 5;

/** Counts in the order of `roles`. */
const noRoles = () => roles.map(() => 0);

/** The kills of a moment's deaths, in order; a death without a position has none. */
function killsOf(game: GameDigest, deaths: GameDigest["deaths"]) {
	return deaths.map(([second, victim]) =>
		game.kills.find(([at, dead]) => at === second && dead === victim),
	);
}

/** Whether one of these deaths of `game` is a gank kill (K65). */
export function hasGankKill(game: GameDigest, deaths: GameDigest["deaths"]) {
	return killsOf(game, deaths).some(
		(kill) => kill !== undefined && isGank(kill),
	);
}

/**
 * The pro gank moments (deaths at most 15 s apart with a gank kill): the gank
 * kills and those alone in their moment (K72); and, of the moments without a
 * roam kill, those by the ganked side's deaths (row `k - 1`, 1 to 5) and the
 * gankers' (0 to 5), and the roles of the other deaths of each side.
 */
export function gankMoments(games: readonly GameDigest[]) {
	const score = Array.from({ length: most }, () =>
		Array.from({ length: most + 1 }, () => 0),
	);
	const victims = noRoles();
	const gankers = noRoles();
	let kills = 0;
	let lone = 0;
	for (const game of games)
		for (const deaths of fightsOf(game.deaths)) {
			const found = killsOf(game, deaths);
			const ganks = found.filter(
				(kill): kill is Kill => kill !== undefined && isGank(kill),
			);
			const [first] = ganks;
			if (!first) continue;
			kills += ganks.length;
			if (deaths.length === 1) lone++;
			if (found.some((kill) => kill !== undefined && isRoam(kill))) continue;
			const ganked = teamOf(first[1]);
			const own = deaths.map(([, pid]) => teamOf(pid) === ganked);
			const lost = own.filter(Boolean).length;
			const traded = own.length - lost;
			const row = score[lost - 1];
			if (!row || traded > most) continue;
			row[traded] = (row[traded] ?? 0) + 1;
			for (const [index, [, pid]] of deaths.entries()) {
				if (found[index] === first) continue;
				const counts = own[index] ? victims : gankers;
				const role = (pid - 1) % roles.length;
				counts[role] = (counts[role] ?? 0) + 1;
			}
		}
	return { kills, lone, score, victims, gankers };
}

/** What the simulation draws a gank's moment from (`pro-plays.json`). */
export function gankTrades(games: readonly GameDigest[]): GankTrades {
	const { score, victims, gankers } = gankMoments(games);
	return { score, victims, gankers };
}

/** K72 (#1535): the gank kills, and those alone in their moment. */
export function loneGanks(
	games: readonly GameDigest[],
): RealTimelines["variety"]["loneGanks"] {
	const { kills, lone } = gankMoments(games);
	return { kills, lone, bp: bp(lone, kills) };
}
