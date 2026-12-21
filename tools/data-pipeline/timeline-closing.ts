import type { RealProTowers } from "@rift-legends/contracts/real-pro-towers";
import { coreRules as rules } from "../../packages/core/pipeline.ts";
import { conversionWindow, fightsOf, teamOf } from "./timeline-stats.ts";
import type { GameDigest, Team } from "./timelines.ts";

// How the pros close a game once a base is open (#1848): the fights that
// come right after an inhibitor, how soon a won fight is converted with the
// base open, and the base turrets of other lanes that fall in the last push.

const teams: readonly Team[] = [100, 200];
const lanes = ["top", "mid", "bot"] as const;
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
/** Seconds before the end that the final push starts at. */
const finalPush = 60;
const innerTier = 2;
const baseTier = 3;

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
			const blue = deaths.filter(([, pid]) => teamOf(pid) === 100).length;
			const red = deaths.length - blue;
			if (blue === red) continue;
			const winner: Team = blue < red ? 100 : 200;
			const last = deaths.at(-1)?.[0] ?? 0;
			if (!baseOpen(game, winner, last)) continue;
			const taken = game.objectives.find(
				([at, , by]) =>
					by === winner && at > last && at <= last + conversionWindow,
			);
			if (!taken) continue;
			const span = Math.floor((taken[0] - last - 1) / delaySpan);
			delays[span] = (delays[span] ?? 0) + 1;
		}
	return delays;
}

/**
 * The loser's base turrets standing a minute before the end in a lane whose
 * inner tower was down, in games where the winner had the base open then,
 * and those that fell by the end (#1848).
 */
export function finalPushTurrets(
	games: readonly GameDigest[],
): RealProTowers["finalPush"] {
	let fell = 0;
	let standing = 0;
	for (const game of games) {
		const from = game.end - finalPush;
		if (!baseOpen(game, game.winner, from)) continue;
		for (const lane of lanes) {
			const fall = (tier: number) =>
				game.turrets.find(
					([, owner, where, level]) =>
						owner !== game.winner && where === lane && level === tier,
				)?.[0];
			const inner = fall(innerTier);
			const base = fall(baseTier);
			if (inner === undefined || inner >= from) continue;
			if (base !== undefined && base < from) continue;
			standing++;
			if (base !== undefined && base <= game.end) fell++;
		}
	}
	return { fell, standing };
}
