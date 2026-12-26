import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { placeAmong, rivalsOf } from "../src/renderer/market/rivals";
import type { MarketRow } from "../src/renderer/market-rows";

// Plan 30, U6 (#1677): the value of a player beside those of his position in
// his league, told only from the ranges the user sees.

const row = (id: string, min: number, max: number, change: object = {}) =>
	({
		id,
		role: "mid",
		league: "LCK",
		market: { value: { min, max } },
		...change,
	}) as unknown as MarketRow;
const ids = (rows: readonly MarketRow[]) => rows.map(({ id }) => id);

describe("rivalsOf", () => {
	const own = row("own", 30, 40);

	test("has him and those of his main position and league, dearest first", () => {
		const rows = [
			row("cheap", 1, 3),
			own,
			row("dear", 50, 60),
			row("top", 80, 90, { role: "top" }),
			row("away", 80, 90, { league: "LEC" }),
			row("flex", 80, 90, {
				role: "top",
				positions: [{ role: "mid", mastery: 90 }],
			}),
		];
		expect(ids(rivalsOf(own, rows))).toEqual(["dear", "own", "cheap"]);
	});

	test("is empty without a league, a value or anybody to compare with", () => {
		const free = row("free", 1, 2, { league: undefined });
		expect(rivalsOf(free, [free, own])).toEqual([]);
		expect(rivalsOf(own, [own, row("x", 1, 2, { market: undefined })])).toEqual(
			[],
		);
		const unknown = row("own", 1, 2, { market: undefined });
		expect(rivalsOf(unknown, [unknown, row("x", 1, 2)])).toEqual([]);
	});
});

const range = fc
	.tuple(fc.nat(100), fc.integer({ min: 1, max: 40 }))
	.map(([min, width]) => ({ min, max: min + width }));

describe("placeAmong", () => {
	const own = { min: 30, max: 40 };

	test("is sure when no range touches his", () => {
		expect(
			placeAmong(own, [
				{ min: 41, max: 60 },
				{ min: 1, max: 29 },
			]),
		).toEqual({ place: 2, sure: true });
	});

	test("follows the centre shown, as an estimate, when they overlap", () => {
		expect(placeAmong(own, [{ min: 39, max: 60 }])).toEqual({
			place: 2,
			sure: false,
		});
		expect(placeAmong(own, [{ min: 20, max: 30 }])).toEqual({
			place: 1,
			sure: false,
		});
	});

	test("two with the same centre share the place, as an estimate", () => {
		expect(placeAmong(own, [own])).toEqual({ place: 1, sure: false });
	});

	test("a sure place holds wherever in the ranges the values are", async () => {
		await fc.assert(
			fc.property(
				range,
				fc.array(range, { maxLength: 9 }),
				fc.array(fc.double({ min: 0, max: 1, noNaN: true }), {
					minLength: 10,
					maxLength: 10,
				}),
				(mine, others, at) => {
					const { place, sure } = placeAmong(mine, others);
					const value = (r: { min: number; max: number }, i: number) =>
						r.min + (r.max - r.min) * (at[i] ?? 0);
					const real =
						1 +
						others.filter((r, i) => value(r, i + 1) > value(mine, 0)).length;
					if (sure) expect(real).toBe(place);
				},
			),
		);
	});
});
