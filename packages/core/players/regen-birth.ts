import type { AiContent, Role } from "@rift-legends/contracts";
import {
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
} from "@rift-legends/contracts/player-attributes";
import {
	LEVEL_STRETCH,
	levelWeight,
} from "@rift-legends/contracts/player-level";
import { SCALE } from "../math/fixed";
import { clamp, max, roundHalfEven } from "../math/int";
import { int, weighted } from "../rng/helpers";
import type { Rng } from "../rng/streams";
import { type Attributes, weightedAttributes } from "./level";

// The figures a regen is born with (plan 16, §5), next to the starters of his
// region's league. Starting values, to calibrate in #1696 (B4, B5 and B7).

export type Champion = AiContent["champions"][number];

/** Points over the league's median at each share of the draws, out of 10,000. */
type Spread = readonly (readonly [share: number, gap: number])[];
const LEVEL: Spread = [
	[0, -36],
	[100, -32],
	[1_000, -26],
	[5_000, -18],
	[9_000, -10],
	[9_900, -4],
	[10_000, -2],
];
const POTENTIAL: Spread = [
	[0, -24],
	[100, -20],
	[1_000, -12],
	[5_000, -4],
	[9_000, 4],
	[9_900, 12],
	[10_000, 14],
];
const LOWEST_LEVEL = 40;
const HIGHEST_POTENTIAL = 95;
const ROOM_TO_GROW = 5;

/** A gap of the spread, straight between its points. */
function drawGap(rng: Rng, spread: Spread): number {
	const share = int(rng, 0, SCALE);
	const next = max(
		1,
		spread.findIndex(([end]) => end >= share),
	);
	const [from, low] = spread[next - 1] as Spread[number];
	const [to, high] = spread[next] as Spread[number];
	return low + roundHalfEven((high - low) * (share - from), to - from);
}

/** Level at birth and hidden potential in a league of that `median` (G5). */
export function drawLevels(rng: Rng, median: number) {
	const highest = HIGHEST_POTENTIAL - ROOM_TO_GROW;
	const level = clamp(median + drawGap(rng, LEVEL), LOWEST_LEVEL, highest);
	const potential = clamp(
		median + drawGap(rng, POTENTIAL),
		level + ROOM_TO_GROW,
		HIGHEST_POTENTIAL,
	);
	return { level, potential };
}

const attributesOf = (value: (name: PlayerAttribute) => number): Attributes =>
	Object.fromEntries(
		PLAYER_ATTRIBUTES.map((name) => [name, value(name)]),
	) as Record<PlayerAttribute, number>;

interface Starter {
	readonly level: number;
	readonly attributes: Attributes;
}

/** The mean starter of a position: its level and each attribute. */
function meanStarter(starters: readonly Starter[]): Starter {
	const mean = (value: (starter: Starter) => number) =>
		roundHalfEven(
			starters.reduce((sum, starter) => sum + value(starter), 0),
			starters.length,
		);
	return {
		level: mean(({ level }) => level),
		attributes: attributesOf((name) =>
			mean(({ attributes }) => attributes[name]),
		),
	};
}

const NOISE = 6;
/** The key attributes of his position stand out over the rest (G6). */
const KEY_BONUS = 4;
/** The starters stand out by their experience, and he has none. */
const NEWCOMER_EXPERIENCE = -12;

function startsWith(role: Role, name: PlayerAttribute) {
	if (name === "experience") return NEWCOMER_EXPERIENCE;
	return levelWeight(role, name) > 1 ? KEY_BONUS : 0;
}

/**
 * Attributes that weigh `level` in the scale of the `starters` of his position:
 * their mean, with noise, moved as a whole. `noise` is what sets him apart.
 */
export function drawAttributes(
	rng: Rng,
	role: Role,
	level: number,
	starters: readonly Starter[],
) {
	const mean = meanStarter(starters);
	const noise = attributesOf(() => int(rng, -NOISE, NOISE));
	const shape = attributesOf(
		(name) => mean.attributes[name] + startsWith(role, name) + noise[name],
	);
	const target = weightedAttributes(role, mean.attributes);
	const { total, weights } = weightedAttributes(role, shape);
	// The inverse of `levelAfter`, over what the shape already weighs.
	const shift = roundHalfEven(
		(target.total - total) * LEVEL_STRETCH.numerator +
			(level - mean.level) * weights * LEVEL_STRETCH.denominator,
		weights * LEVEL_STRETCH.numerator,
	);
	return {
		attributes: attributesOf((name) => clamp(shape[name] + shift, 0, 100)),
		noise,
	};
}

const MAINS = { min: 1, max: 2, mastery: { min: 55, max: 65 } } as const;
const SECONDARY = { min: 2, max: 4, mastery: { min: 40, max: 54 } } as const;

/** The pros' favourites first: without it, half a pool is champions nobody plays. */
const TIER_WEIGHT = { "S+": 6, S: 5, A: 4, B: 3, C: 2, D: 1 } as const;

/** What a region plays more or less than the others: 10,000 is a tier. */
export interface ChampionStyle {
	readonly champions: readonly {
		readonly champion: string;
		readonly role: Role;
		readonly bias: number;
	}[];
}

/**
 * His champions (G8): ones of his position, the likelier the better
 * their tier and the more his region plays them. A position with few gives the ones it has.
 */
export function drawPool(
	rng: Rng,
	role: Role,
	champions: readonly Champion[],
	style: ChampionStyle,
) {
	const biases = new Map(
		style.champions
			.filter((entry) => entry.role === role)
			.map(({ champion, bias }) => [champion, bias]),
	);
	const left = champions
		.map((champion) => {
			const tier = champion.positions.find((at) => at.role === role)?.tier;
			const liking = max(0, SCALE + (biases.get(champion.id) ?? 0));
			return { champion, weight: tier ? TIER_WEIGHT[tier] * liking : 0 };
		})
		.filter(({ weight }) => weight > 0);
	const draw = (range: typeof MAINS | typeof SECONDARY) => {
		const drawn: { champion: Champion; value: number }[] = [];
		const count = int(rng, range.min, range.max);
		while (drawn.length < count && left.length) {
			const at = weighted(
				rng,
				left.map(({ weight }) => weight),
			);
			const [row] = left.splice(at, 1);
			const { min, max: highest } = range.mastery;
			if (row)
				drawn.push({ champion: row.champion, value: int(rng, min, highest) });
		}
		// Stable: the one he plays best goes first.
		return drawn.sort((a, b) => b.value - a.value);
	};
	return { mains: draw(MAINS), secondary: draw(SECONDARY) };
}
