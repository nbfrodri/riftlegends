import type { RealProTowers } from "@rift-legends/contracts/real-pro-towers";
import { coreRules as rules } from "../../packages/core/pipeline.ts";
import { conversionWindow, fightsOf, teamOf } from "./timeline-stats.ts";
import type { GameDigest, Team } from "./timelines.ts";

// How the pros close a game once a base is open (#1848): the fights that
// come right after an inhibitor and how soon a won fight is converted with
// the base open.

/** Where the inhibitors of `inhibitorFights` count from: 25:00, the late phase of `fightRate`. */
const lateFrom = 25 * 60;
/** Seconds after an inhibitor in which a fight counts as its. */
const afterInhibitor = 30;
/** Seconds before an inhibitor in which its owner's deaths are counted. */
const deathsBefore = 40;
/** Deaths of the owner in those seconds that still leave its defenders up. */
const defendersUp = 1;
/** Seconds of a span of `openBaseDelays`. */
const delaySpan = 5;

/** Seconds an inhibitor stays down. */
const inhibitorDown = rules.inhibitorRespawn;

/** The fights of a game: two or more deaths. */
const fightsIn = (game: GameDigest) =>
	fightsOf(game.deaths).filter((deaths) => deaths.length >= 2);

/** Whether `team` has an inhibitor of its rival down at `second`. */
const baseOpen = (game: GameDigest, team: Team, second: number) =>
	game.objectives.some(
		([at, kind, by]) =>
			kind === "inhibitor" &&
			by === team &&
			at <= second &&
			second < at + inhibitorDown,
	);

/**
 * The fights that start in the 30 s after an inhibitor from 25:00 whose
 * owner lost at most one player in the 40 s before it, and the seconds of
 * those spans that were played (#1848).
 */
export function inhibitorFights(
	games: readonly GameDigest[],
): RealProTowers["inhibitorFights"] {
	let fights = 0;
	let seconds = 0;
	for (const game of games) {
		const starts = fightsIn(game).map((deaths) => deaths[0]?.[0] ?? 0);
		for (const [at, kind, by] of game.objectives) {
			if (kind !== "inhibitor" || at < lateFrom) continue;
			const lost = game.deaths.filter(
				([second, pid]) =>
					teamOf(pid) !== by && second >= at - deathsBefore && second <= at,
			).length;
			if (lost > defendersUp) continue;
			seconds += Math.min(afterInhibitor, game.end - at);
			fights += starts.filter(
				(start) => start >= at && start < at + afterInhibitor,
			).length;
		}
	}
	return { fights, seconds };
}

/**
 * Of the fights won with the loser's base open, the seconds from the last
 * death to the winner's first objective within 60 s, by 5-second span
 * (#1848).
 */
export function openBaseDelays(
	games: readonly GameDigest[],
): RealProTowers["openBaseDelays"] {
	const delays = Array.from({ length: conversionWindow / delaySpan }, () => 0);
	for (const game of games)
		for (const deaths of fightsOf(game.deaths)) {
			const delay = openBaseDelay(game, deaths);
			if (delay === undefined) continue;
			const span = Math.floor((delay - 1) / delaySpan);
			delays[span] = (delays[span] ?? 0) + 1;
		}
	return delays;
}

/**
 * Seconds from the last of `deaths` to the first objective of the side
 * that won them, within 60 s, if it won them with the loser's base open.
 */
function openBaseDelay(game: GameDigest, deaths: GameDigest["deaths"]) {
	const blue = deaths.filter(([, pid]) => teamOf(pid) === 100).length;
	const red = deaths.length - blue;
	if (blue === red) return undefined;
	const winner: Team = blue < red ? 100 : 200;
	const last = deaths.at(-1)?.[0] ?? 0;
	if (!baseOpen(game, winner, last)) return undefined;
	const taken = game.objectives.find(
		([at, , by]) => by === winner && at > last && at <= last + conversionWindow,
	);
	return taken && taken[0] - last;
}
