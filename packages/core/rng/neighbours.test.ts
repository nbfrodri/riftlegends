import { describe, expect, test } from "vitest";
import { idiv } from "../math/int";
import { int } from "./helpers";
import { SCOPES } from "./scopes";
import { deriveSeed } from "./seeds";
import { createRng } from "./streams";

// #1927: two streams whose seed words differ by one in a single place are as
// independent as any two. FNV-1a barely mixes its last word, so before
// `createRng` mixed the seed the neighbours' first draws went together. A coin
// and a range of 8 look at the low bits, which hold their own link: the parity
// survives a test in tenths. Roots and words are fixed, so it never varies.

const PAIRS = 20_000;
const NEIGHBOURS = 40;
/** Roots far apart, one for each run of neighbouring values. */
const root = (run: number) => (run * 0x9e3779b1) >>> 0;

/** The most ids of a scope, and every place of a layout up to it. */
const LAYOUTS = [1, 2, 3, 4, 5, 6].flatMap((ids) =>
	Array.from({ length: ids + 1 }, (_, place) => ({ ids, place })),
);

/** The seed of a layout whose word at `place` (0, the root) is `value`. */
function seedOf(ids: number, place: number, run: number, value: number) {
	const words = Array.from({ length: ids }, (_, i) => 3 * i + 1);
	if (place === 0)
		return deriveSeed((root(run) + value) >>> 0, SCOPES.match, ...words);
	words[place - 1] = value;
	return deriveSeed(root(run), SCOPES.match, ...words);
}

const DRAWS = {
	tenths: 10,
	eighths: 8,
	coin: 2,
} as const;

/**
 * How far the table of both neighbours' first draws is from independent: its
 * chi-squared over its mean, in standard deviations, squared.
 */
function excess(table: readonly number[], size: number) {
	const expected = PAIRS / (size * size);
	const chi = table.reduce((sum, n) => sum + (n - expected) ** 2 / expected, 0);
	const free = size * size - 1;
	return chi > free ? (chi - free) ** 2 / (2 * free) : 0;
}

describe.each(LAYOUTS)(
	"word $place of a seed with $ids ids",
	({ ids, place }) => {
		test.each(Object.entries(DRAWS))(
			"neighbouring values give independent first %s",
			(_, size) => {
				const table = new Array<number>(size * size).fill(0);
				for (let i = 0; i < PAIRS; i++) {
					const run = idiv(i, NEIGHBOURS);
					const [one, next] = [0, 1].map((step) =>
						int(
							createRng(seedOf(ids, place, run, (i % NEIGHBOURS) + step)),
							0,
							size - 1,
						),
					) as [number, number];
					table[one * size + next] = (table[one * size + next] ?? 0) + 1;
				}
				expect(excess(table, size)).toBeLessThan(5 ** 2);
			},
		);
	},
);
