import { z } from "zod";

const total = z.int().min(0);
/** A sum of differences against the lane rival: it can be negative. */
const difference = z.int();

const LIMIT = "A count exceeds the games or seconds it comes from";

/** Checks that each part is no larger than the whole it is counted from. */
function atMost<K extends string>(pairs: readonly (readonly [K, K])[]) {
	return (sums: Readonly<Record<K, number>>) =>
		pairs.every(([part, whole]) => sums[part] <= sums[whole]);
}

/**
 * What one player added up in a season, competition and role (plan 42, §3.3).
 * The career projections and the real last season use the same sums; the core
 * derives every pro stat from them (`packages/core/stats`).
 */
export const statSums = z
	.strictObject({
		// Base: every game counts, old records included.
		games: total,
		wins: total,
		seconds: total,
		kills: total,
		deaths: total,
		assists: total,
		gold: total,
		damage: total,
		vision: total,
		teamKills: total,
		teamDeaths: total,
		teamGold: total,
		teamDamage: total,
		// CS: games that know it. Real LPL games have CS but no timeline.
		csGames: total,
		csSeconds: total,
		cs: total,
		// Detail: games with the fields of plan 42 (R2) or a Riot timeline.
		detailedGames: total,
		detailedSeconds: total,
		damageTaken: total,
		teamDamageTaken: total,
		soloKills: total,
		firstBloodKills: total,
		firstBloodAssists: total,
		// Wards: detailed games that know them. A simulated game knows them
		// only once the simulation estimates them (#1374).
		wardGames: total,
		wardSeconds: total,
		wardsPlaced: total,
		wardsCleared: total,
		controlWards: total,
		// Lane: games with a 10:00 or 15:00 mark, and the differences summed.
		games10: total,
		goldDiff10: difference,
		csDiff10: difference,
		xpDiff10: difference,
		games15: total,
		goldDiff15: difference,
		csDiff15: difference,
		xpDiff15: difference,
	})
	.refine(
		atMost([
			["wins", "games"],
			["detailedGames", "games"],
			["detailedSeconds", "seconds"],
			["csGames", "games"],
			["csSeconds", "seconds"],
			["wardGames", "detailedGames"],
			["wardSeconds", "detailedSeconds"],
			["games10", "detailedGames"],
			["games15", "games10"],
		]),
		LIMIT,
	);

export type StatSums = z.infer<typeof statSums>;

/** What one team added up in a season and competition (plan 42, §3.3). */
export const teamStatSums = z
	.strictObject({
		games: total,
		wins: total,
		seconds: total,
		firstBloods: total,
		firstTowers: total,
		firstDragons: total,
		heralds: total,
		firstBarons: total,
		dragons: total,
		dragonsAgainst: total,
		/** Games that say how many dragons each side took. */
		dragonGames: total,
		/** Games that say who took each first; the rates divide by them. */
		detailedGames: total,
	})
	.refine(
		atMost([
			["wins", "games"],
			["detailedGames", "games"],
			["dragonGames", "games"],
			["firstBloods", "detailedGames"],
			["firstTowers", "detailedGames"],
			["firstDragons", "detailedGames"],
			["heralds", "detailedGames"],
			["firstBarons", "detailedGames"],
		]),
		LIMIT,
	);

export type TeamStatSums = z.infer<typeof teamStatSums>;
