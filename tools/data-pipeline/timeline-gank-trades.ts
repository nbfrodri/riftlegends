import type { RealProGanks } from "@rift-legends/contracts/real-pro-ganks";
import type { RealTimelines } from "@rift-legends/contracts/real-timelines";
import { bp, fightsOf, roles, teamOf } from "./timeline-stats.ts";
import { isGank, isRoam } from "./timeline-variety.ts";
import { zoneAt } from "./timeline-zones.ts";
import type { GameDigest, Kill } from "./timelines.ts";

// The trades of the ganks (#1535). In the pros, 45 % of the gank kills fall
// in a moment with more deaths: the jungler finds a second kill, the other
// side answers, or both. The simulation draws each gank's moment from these
// counts, and the early fights leave those moments to the ganks. The moments
// with a roam kill (39 %) are the roams' (E6, user 14-12): the trades count
// only the others.

type GankTrades = RealProGanks["gankTrades"];

/** Deaths of one side a score counts up to: a respawn inside a moment is left out. */
const most = 5;

/**
 * Counts in the order of `roles`, for each gank lane (top, mid and bot) and
 * each role of the gank's first victim.
 */
const byLane = () => [0, 1, 2].map(() => roles.map(() => roles.map(() => 0)));

/** The gank lanes, in the order of the rows of `byLane`. */
const LANES = ["lane-top", "lane-mid", "lane-bot"];

/**
 * Where a death fell, from the victim's side, as an index of `gankTrades.zones`:
 * a lane, the river, a pit, the victim's jungle or the enemy's. A base is left
 * out.
 */
function placeOf([, victim, , , x, y]: Kill) {
	const zone = zoneAt(x, y);
	if (zone.startsWith("lane-")) return 0;
	if (zone === "river") return 1;
	if (zone.endsWith("-pit")) return 2;
	if (!zone.startsWith("jungle-")) return undefined;
	const own = zone.startsWith(
		teamOf(victim) === 100 ? "jungle-blue" : "jungle-red",
	);
	return own ? 3 : 4;
}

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
 * gankers' (0 to 5), the roles of the other deaths of each side by the
 * gank's lane and the role of its first victim (user, 14-12), and where
 * they fell.
 */
export function gankMoments(games: readonly GameDigest[]) {
	const score = Array.from({ length: most }, () =>
		Array.from({ length: most + 1 }, () => 0),
	);
	const firstBot = { bot: 0, support: 0 };
	const victims = byLane();
	const gankers = byLane();
	const zones = [0, 0, 0, 0, 0];
	let kills = 0;
	let lone = 0;
	function countPlace(at: Kill | undefined) {
		const place = at === undefined ? undefined : placeOf(at);
		if (place !== undefined) zones[place] = (zones[place] ?? 0) + 1;
	}

	function countTrades(
		deaths: GameDigest["deaths"],
		found: (Kill | undefined)[],
		first: Kill,
		own: boolean[],
		lane: number,
		firstRole: number,
	) {
		for (const [index, [, pid]] of deaths.entries()) {
			if (found[index] === first) continue;
			const counts = (own[index] ? victims : gankers)[lane]?.[firstRole];
			if (!counts) throw new Error(`No row for lane ${lane}, ${firstRole}`);
			const role = (pid - 1) % roles.length;
			counts[role] = (counts[role] ?? 0) + 1;
			countPlace(found[index]);
		}
	}

	function recordScore(
		deaths: GameDigest["deaths"],
		found: (Kill | undefined)[],
		first: Kill,
		lane: number,
		firstRole: number,
	) {
		const ganked = teamOf(first[1]);
		// A gank kill is always in a lane (K65): never drop one silently.
		if (lane < 0) throw new Error(`A gank kill off the lanes: ${first}`);
		const own = deaths.map(([, pid]) => teamOf(pid) === ganked);
		const lost = own.filter(Boolean).length;
		const traded = own.length - lost;
		const row = score[lost - 1];
		if (!row || traded > most) return;
		row[traded] = (row[traded] ?? 0) + 1;
		countTrades(deaths, found, first, own, lane, firstRole);
	}

	function countMoment(game: GameDigest, deaths: GameDigest["deaths"]) {
		const found = killsOf(game, deaths);
		const ganks = found.filter(
			(kill): kill is Kill => kill !== undefined && isGank(kill),
		);
		const [first] = ganks;
		if (!first) return;
		kills += ganks.length;
		if (deaths.length === 1) lone++;
		// Count the opening K65 victim before filtering out roam moments.
		const firstRole = (first[1] - 1) % roles.length;
		const role = roles[firstRole];
		const zone = zoneAt(first[4], first[5]);
		if (zone === "lane-bot" && (role === "bot" || role === "support"))
			firstBot[role]++;
		if (found.some((kill) => kill !== undefined && isRoam(kill))) return;
		recordScore(deaths, found, first, LANES.indexOf(zone), firstRole);
	}

	for (const game of games)
		for (const deaths of fightsOf(game.deaths)) countMoment(game, deaths);
	return { kills, lone, firstBot, score, victims, gankers, zones };
}

/** What the simulation draws a gank's moment from (`pro-ganks.json`). */
export function gankTrades(games: readonly GameDigest[]): GankTrades {
	const { firstBot, score, victims, gankers, zones } = gankMoments(games);
	return { firstBot, score, victims, gankers, zones };
}

/** K72 (#1535): the gank kills, and those alone in their moment. */
export function loneGanks(
	games: readonly GameDigest[],
): RealTimelines["variety"]["loneGanks"] {
	const { kills, lone } = gankMoments(games);
	return { kills, lone, bp: bp(lone, kills) };
}
