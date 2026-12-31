import type { AiSettings } from "@rift-legends/contracts";
import { type Fixed, mul, SCALE } from "../math/fixed";
import { abs, max } from "../math/int";
import { int, weighted } from "../rng/helpers";
import type { Rng } from "../rng/streams";
import type { Component } from "./context";
import type { Profile } from "./profiles";

export interface Scored {
	readonly champion: string;
	readonly components: readonly Component[];
}

export type Difficulty = "easy" | "normal" | "hard";

/** Multiplier per component key; missing keys weigh ×1. */
export type Weights = Readonly<Partial<Record<string, Fixed>>>;

export interface Decision {
	readonly champion: string;
	readonly total: number;
	readonly components: readonly Component[];
	readonly alternatives: readonly {
		champion: string;
		total: number;
		chance: number;
	}[];
}

/** Plan 07: how each difficulty chooses. Temperature is in points. */
export const DIFFICULTY = {
	easy: {
		pool: 5,
		temperature: 35_000,
		wildcard: 500,
		lookahead: 0,
		readsRival: false,
		readsCrossings: false,
		readsWins: false,
	},
	normal: {
		pool: 3,
		temperature: 20_000,
		wildcard: 500,
		lookahead: 1,
		readsRival: true,
		readsCrossings: true,
		readsWins: false,
	},
	hard: {
		pool: 2,
		temperature: 9_000,
		wildcard: 0,
		lookahead: 2,
		readsRival: true,
		readsCrossings: true,
		// Weighs its picks by what wins the game and reads mastery (#2256).
		readsWins: true,
	},
} as const satisfies Record<Difficulty, unknown>;

/** The wildcard picks uniformly among the candidates just outside the pool, up to this rank. */
const WILDCARD_REACH = 7;

/** e^(−x/4) × 1000 for x = 0, 1, 2…: weights by distance to the best, in quarters of temperature. */
const DECAY = [
	1000, 779, 607, 472, 368, 287, 223, 174, 135, 105, 82, 64, 50, 39, 30, 24, 18,
	14, 11, 9, 7, 5, 4, 3, 2, 2, 1, 1, 1,
];

/** The coach decides; without a coach, the configured difficulty, else normal. */
export const difficultyOf = (settings: AiSettings): Difficulty => {
	const { coachRating } = settings;
	if (coachRating === undefined) return settings.difficulty ?? "normal";
	if (coachRating < 25) return "easy";
	return coachRating < 40 ? "normal" : "hard";
};

/** A candidate with its weighted breakdown, as `choose` reads it. */
export interface Weighed {
	readonly champion: string;
	readonly components: readonly Component[];
	readonly total: number;
}

/** The weighted breakdown of a candidate: nonzero components, largest first. */
const weigh = (scored: Scored, weights: Weights): Weighed => {
	const components = scored.components
		.map(({ key, points }) => ({
			key,
			points: mul(points as Fixed, weights[key] ?? (SCALE as Fixed)),
		}))
		.filter((c) => c.points !== 0)
		.sort((a, b) => abs(b.points) - abs(a.points) || (a.key < b.key ? -1 : 1));
	const total = components.reduce((sum, c) => sum + c.points, 0);
	return { champion: scored.champion, components, total };
};

/** The weighted total of a candidate, without building its breakdown. */
export const weightedTotal = ({ components }: Scored, weights: Weights) => {
	let total = 0;
	for (const { key, points } of components)
		total += mul(points as Fixed, weights[key] ?? (SCALE as Fixed));
	return total;
};

/**
 * The indices of the first `count` entries by total, highest first, ties by
 * champion id: the order of a full sort, without sorting everything.
 */
export const topIndices = (
	totals: readonly number[],
	champions: readonly string[],
	count: number,
): number[] => {
	const top: number[] = [];
	const before = (a: number, b: number) =>
		(totals[a] as number) > (totals[b] as number) ||
		(totals[a] === totals[b] &&
			(champions[a] as string) < (champions[b] as string));
	for (let index = 0; index < totals.length; index++) {
		if (top.length === count && !before(index, top[count - 1] as number))
			continue;
		let at = top.length;
		while (at > 0 && before(index, top[at - 1] as number)) at--;
		top.splice(at, 0, index);
		if (top.length > count) top.pop();
	}
	return top;
};

/**
 * The first `count` candidates by weighted total (ties by id) with their
 * breakdown. Only these are ever read, so the rest are not weighed in full.
 */
export const topRanked = (
	candidates: readonly Scored[],
	weights: Weights,
	count: number,
) =>
	topIndices(
		candidates.map((c) => weightedTotal(c, weights)),
		candidates.map((c) => c.champion),
		count,
	).map((index) => weigh(candidates[index] as Scored, weights));

const share = (part: number, whole: number) =>
	Number((BigInt(part) * 10_000n) / BigInt(whole));

/**
 * How many of the ranked candidates `choose` reads: its pool and the
 * wildcards just outside it, up to `WILDCARD_REACH`.
 */
export const rankedCount = (profile: Profile, difficulty: Difficulty) =>
	max(max(1, DIFFICULTY[difficulty].pool + profile.pool), WILDCARD_REACH);

/**
 * Picks among the best candidates (plan 07, C2): integer weights that fall
 * with the distance to the best, and now and then a wildcard just outside.
 */
export const choose = (
	rng: Rng,
	candidates: readonly Scored[],
	profile: Profile,
	difficulty: Difficulty,
): Decision => {
	if (candidates.length === 0)
		throw new RangeError("No candidates to choose from");
	// `ranked` is read only through `pool` (the first `poolSize`), `outside` (up to
	// rank `WILDCARD_REACH`, so its length and the draw over it are the same as
	// with the full list) and `alternatives` (the first three other than the
	// chosen one, who is itself in the first `max(poolSize, WILDCARD_REACH)`:
	// four entries are enough). Keeping that many leaves every read and every
	// draw of the rng as it was with the whole list ranked.
	return chooseRanked(
		rng,
		topRanked(candidates, profile.weights, rankedCount(profile, difficulty)),
		profile,
		difficulty,
	);
};

/**
 * `choose` with the candidates already ranked: the first `rankedCount` by
 * weighted total (ties by id), as `topRanked` gives them. Not empty.
 */
export const chooseRanked = (
	rng: Rng,
	ranked: readonly Weighed[],
	profile: Profile,
	difficulty: Difficulty,
): Decision => {
	const rules = DIFFICULTY[difficulty];
	const poolSize = max(1, rules.pool + profile.pool);
	const temperature = mul(
		rules.temperature as Fixed,
		profile.temperature as Fixed,
	);
	const wildcard = mul(rules.wildcard as Fixed, profile.wildcard as Fixed);
	const pool = ranked.slice(0, poolSize);
	const best = pool[0]?.total ?? 0;
	const poolWeights = pool.map((c) => {
		const quarters = Number(
			(BigInt(best - c.total) * 4n) / BigInt(temperature),
		);
		return DECAY[quarters] ?? 0;
	});
	const sum = poolWeights.reduce((a, b) => a + b, 0);

	const outside = ranked.slice(poolSize, WILDCARD_REACH);
	const wild =
		wildcard > 0 && outside.length > 0 && int(rng, 0, 9_999) < wildcard;
	const chosen = wild
		? (outside[int(rng, 0, outside.length - 1)] as (typeof ranked)[number])
		: (pool[weighted(rng, poolWeights)] as (typeof ranked)[number]);

	const chanceOf = (champion: string) => {
		const index = pool.findIndex((c) => c.champion === champion);
		return index < 0 ? 0 : share(poolWeights[index] as number, sum);
	};
	return {
		champion: chosen.champion,
		total: chosen.total,
		components: chosen.components,
		alternatives: ranked
			.filter((c) => c.champion !== chosen.champion)
			.slice(0, 3)
			.map((c) => ({
				champion: c.champion,
				total: c.total,
				chance: chanceOf(c.champion),
			})),
	};
};
