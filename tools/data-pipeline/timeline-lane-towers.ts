import type { RealProBase } from "@rift-legends/contracts/real-pro-base";
import type { RealProTowers } from "@rift-legends/contracts/real-pro-towers";
import {
	conversionWindow,
	fightsOf,
	fightWinner,
	hasReach,
	playersUp,
} from "./timeline-stats.ts";
import type { GameDigest, Lane, Team } from "./timelines.ts";

// The pros' lane towers (#1478): how often an outer and an inner tower fall
// per second they stand exposed, by 5-minute span from 15:00. An outer tower
// is exposed from the start; an inner one, once its lane's outer is down.

type Spans = RealProTowers["laneTowers"]["outer"];

/** Where the spans start: 15:00, 20:00, 25:00, 30:00 and 35:00, the last one open. */
const spanStarts = [15, 20, 25, 30, 35].map((minute) => minute * 60);
const lanes: readonly Lane[] = ["top", "mid", "bot"];
const teams: readonly Team[] = [100, 200];
const outerTier = 1;
const innerTier = 2;

const emptySpans = (): [number, number][] => spanStarts.map(() => [0, 0]);

/** Adds a tower exposed from `from` to `to` that fell at `to` if `fell`. */
function expose(
	spans: [number, number][],
	from: number,
	to: number,
	fell: boolean,
) {
	spanStarts.forEach((start, index) => {
		const end = spanStarts[index + 1] ?? Number.POSITIVE_INFINITY;
		const row = spans[index] as [number, number];
		const seconds = Math.min(to, end) - Math.max(from, start);
		if (seconds > 0) row[1] += seconds;
		if (fell && to >= start && to < end) row[0]++;
	});
}

/** The outer and inner towers' falls and exposed seconds by span (#1478). */
export function laneTowers(
	games: readonly GameDigest[],
): RealProTowers["laneTowers"] {
	const outer = emptySpans();
	const inner = emptySpans();
	for (const game of games)
		for (const team of teams)
			for (const lane of lanes) {
				const fall = (tier: number) =>
					game.turrets.find(
						([, owner, where, level]) =>
							owner === team && where === lane && level === tier,
					)?.[0];
				const outerFall = fall(outerTier);
				expose(outer, 0, outerFall ?? game.end, outerFall !== undefined);
				if (outerFall === undefined) continue;
				const innerFall = fall(innerTier);
				expose(
					inner,
					outerFall,
					innerFall ?? game.end,
					innerFall !== undefined,
				);
			}
	return { outer: outer as Spans, inner: inner as Spans };
}

/** Where the spans of `outerWithoutReach` start; the last one is open. */
const paceStarts = [15, 20, 25].map((minute) => minute * 60);

/**
 * The outer towers that fell to a team without the numbers or the baron's buff
 * and the seconds they stood before one, by span (#2005). The players up are
 * those of the second before, so the deaths of a take do not count for it.
 */
export function outerWithoutReach(
	games: readonly GameDigest[],
): RealProBase["outerWithoutReach"] {
	const spans = paceStarts.map((): [number, number] => [0, 0]);
	for (const game of games) {
		const up = playersUp(game);
		for (const team of teams) {
			const falls = lanes.map(
				(lane) =>
					game.turrets.find(
						([, owner, where, tier]) =>
							owner !== team && where === lane && tier === outerTier,
					)?.[0] ?? Number.POSITIVE_INFINITY,
			);
			for (let second = paceStarts[0] ?? 0; second <= game.end; second++) {
				const standing = falls.filter((fall) => second <= fall);
				if (!standing.length || hasReach(game, up, team, second - 1)) continue;
				const span = paceStarts.filter((from) => second >= from).length - 1;
				const rate = spans[span] as [number, number];
				rate[0] += standing.filter((fall) => fall === second).length;
				rate[1] += standing.length;
			}
		}
	}
	return spans as RealProBase["outerWithoutReach"];
}

/** Seconds after a base turret in which its inhibitor follows it (#1848). */
const chainSeconds = 15;
const baseTier = 3;

/** The seconds of the last deaths of the fights `team` won. */
const wonFights = (game: GameDigest, team: Team) =>
	fightsOf(game.deaths)
		.filter((deaths) => fightWinner(deaths) === team)
		.map((deaths) => deaths.at(-1)?.[0] ?? 0);

/** `team`'s base turrets: whether it won a fight in the 60 s before, and whether an inhibitor of its own followed. */
function baseTurretsOf(game: GameDigest, team: Team) {
	const won = wonFights(game, team);
	const inhibitors = game.objectives
		.filter(([, kind, by]) => kind === "inhibitor" && by === team)
		.map(([second]) => second);
	const used = new Set<number>();
	return game.turrets
		.filter(([, owner, , tier]) => owner !== team && tier === baseTier)
		.map(([second]) => {
			const next = inhibitors.findIndex(
				(at, index) =>
					at >= second && at <= second + chainSeconds && !used.has(index),
			);
			if (next >= 0) used.add(next);
			return {
				afterFight: won.some(
					(last) => last <= second && second <= last + conversionWindow,
				),
				followed: next >= 0,
			};
		});
}

/**
 * The base turrets whose taker took an inhibitor within 15 s after them,
 * each inhibitor following one turret only, and all that fell: in the 60 s
 * after a fight their taker won, and the rest (#1848).
 */
export function baseTurretChain(
	games: readonly GameDigest[],
): RealProTowers["baseTurretChain"] {
	const turrets = games.flatMap((game) =>
		teams.flatMap((team) => baseTurretsOf(game, team)),
	);
	const count = (after: boolean): [number, number] => {
		const all = turrets.filter(({ afterFight }) => afterFight === after);
		return [all.filter(({ followed }) => followed).length, all.length];
	};
	return { afterFight: count(true), alone: count(false) };
}
