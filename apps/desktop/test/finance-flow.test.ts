import type { CareerFinances } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import {
	seasonFlow as flowOf,
	limitParts,
} from "../src/renderer/careers/finance-flow";
import { layoutFlow, MIN_LABEL } from "../src/renderer/careers/flow-layout";
import { recounted } from "./with-finances";

// #1622: the season's money as a flow. Every dollar that comes in goes to one
// of three pots, and what is left in two of them is what the core says.

const seasonFlow = (view: CareerFinances) => flowOf(recounted(view));

const sum = (values: readonly { value: number }[]) =>
	values.reduce((total, { value }) => total + value, 0);

const base: CareerFinances = {
	season: 2026,
	team: "forge",
	income: {
		value: 10_000,
		parts: { distribution: 500, sponsorship: 4500, prizes: 1000, fans: 4000 },
	},
	transferBudget: {
		value: 2000,
		parts: { base: 2000, objectives: 0, carryover: 0, granted: 0 },
	},
	wageCap: { value: 6000, parts: { base: 6000, leagueMinimum: 0 } },
	wages: { value: 4000, parts: { players: 3000, staff: 1000 } },
	contracts: [],
	moved: { sale: 0, transfer: 0, buyout: 0, release: 0 },
	reserved: { transfers: 0, wages: 0 },
	left: { transfers: 2000, wages: 2000 },
	leagueCap: null,
	request: null,
	canAsk: null,
} as unknown as CareerFinances;

describe("seasonFlow", () => {
	test("groups the small sources and leaves out what is zero", () => {
		const flow = seasonFlow(base);
		expect(flow.sources).toEqual([
			{ key: "fans", value: 4000 },
			{ key: "sponsorship", value: 4500 },
			{ key: "league", value: 1500 },
		]);
		expect(flow.total).toBe(10_000);
		expect(flow.pots).toEqual([
			{ key: "transfers", value: 2000 },
			{ key: "wages", value: 6000 },
			{ key: "club", value: 2000 },
		]);
		expect(flow.uses).toEqual([
			{ pot: "transfers", key: "free", value: 2000 },
			{ pot: "wages", key: "players", value: 3000 },
			{ pot: "wages", key: "staff", value: 1000 },
			{ pot: "wages", key: "free", value: 2000 },
		]);
	});

	test("the board's extra and the sales come in on top of the income, for signings", () => {
		const flow = seasonFlow({
			...base,
			transferBudget: {
				value: 1900,
				parts: { base: 2000, objectives: -500, carryover: 150, granted: 250 },
			},
			moved: { sale: 400, transfer: 300, buyout: 200, release: 50 },
			reserved: { transfers: 100, wages: 500 },
			left: { transfers: 1650, wages: 1500 },
		});
		expect(flow.sources.slice(3)).toEqual([
			{ key: "extra", value: 400 },
			{ key: "sales", value: 400 },
		]);
		expect(flow.total).toBe(10_800);
		expect(flow.pots).toEqual([
			{ key: "transfers", value: 2300 },
			{ key: "wages", value: 6000 },
			{ key: "club", value: 2500 },
		]);
		expect(flow.club).toEqual({ running: 2000, cut: 500, forbidden: 0 });
		expect(flow.uses).toEqual([
			{ pot: "transfers", key: "spent", value: 550 },
			{ pot: "transfers", key: "waiting", value: 100 },
			{ pot: "transfers", key: "free", value: 1650 },
			{ pot: "wages", key: "players", value: 3000 },
			{ pot: "wages", key: "staff", value: 1000 },
			{ pot: "wages", key: "waiting", value: 500 },
			{ pot: "wages", key: "free", value: 1500 },
		]);
	});

	test("what the board allows and the league forbids stays in the club", () => {
		const flow = seasonFlow({
			...base,
			leagueCap: { value: 5000, estimated: true, left: 1000 },
		});
		expect(flow.pots[1]).toEqual({ key: "wages", value: 5000 });
		expect(flow.club).toEqual({ running: 2000, cut: 0, forbidden: 1000 });
	});

	test("over the cap, the wages take what they cost and nothing is free", () => {
		const flow = seasonFlow({
			...base,
			leagueCap: { value: 3500, estimated: true, left: -500 },
		});
		expect(flow.pots[1]).toEqual({ key: "wages", value: 4000 });
		expect(flow.club.forbidden).toBe(2000);
		expect(
			flow.uses.filter(({ pot }) => pot === "wages").map(({ key }) => key),
		).toEqual(["players", "staff"]);
	});

	test("wages above what the income leaves are covered by the club, and the cut stays whole", () => {
		const over = {
			...base,
			wages: { value: 8500, parts: { players: 7500, staff: 1000 } },
			left: { transfers: 2000, wages: -2500 },
		};
		const flow = seasonFlow(over);
		expect(flow.sources.at(-1)).toEqual({ key: "cover", value: 500 });
		expect(flow.total).toBe(10_500);
		expect(sum(flow.pots)).toBe(10_500);
		expect(flow.club).toEqual({ running: 0, cut: 0, forbidden: 0 });
		const punished = seasonFlow({
			...over,
			transferBudget: {
				value: 1500,
				parts: { base: 2000, objectives: -500, carryover: 0, granted: 0 },
			},
			left: { transfers: 1500, wages: -2500 },
		});
		expect(punished.club.cut).toBe(500);
		expect(punished.sources.at(-1)).toEqual({ key: "cover", value: 500 });
		expect(sum(punished.pots)).toBe(punished.total);
	});

	test("what comes in is what is shared out, and each pot is what it is used for", async () => {
		const amount = fc.integer({ min: 0, max: 900 });
		await fc.assert(
			fc.property(
				fc.record({
					carryover: amount,
					granted: amount,
					sale: amount,
					cut: amount,
					bought: amount,
					staff: fc.integer({ min: 0, max: 9000 }),
					league: fc.option(fc.integer({ min: 3000, max: 9000 })),
				}),
				({ carryover, granted, sale, cut, bought, staff, league }) => {
					const value = 2000 - cut + carryover + granted;
					const wages = 3000 + staff;
					const spent = Math.min(bought, value + sale);
					const flow = seasonFlow({
						...base,
						transferBudget: {
							value,
							parts: { base: 2000, objectives: -cut, carryover, granted },
						},
						wages: { value: wages, parts: { players: 3000, staff } },
						moved: { sale, transfer: spent, buyout: 0, release: 0 },
						left: { transfers: value + sale - spent, wages: 6000 - wages },
						leagueCap:
							league === null
								? null
								: {
										value: league,
										estimated: false,
										left: league - wages,
									},
					});
					expect(sum(flow.sources)).toBe(flow.total);
					expect(sum(flow.pots)).toBe(flow.total);
					const { running, cut: kept, forbidden } = flow.club;
					expect(kept).toBe(cut);
					expect(running + kept + forbidden).toBe(flow.pots[2].value);
					for (const key of ["transfers", "wages"] as const)
						expect(sum(flow.uses.filter(({ pot }) => pot === key))).toBe(
							flow.pots.find((pot) => pot.key === key)?.value,
						);
				},
			),
		);
	});
});

describe("limitParts", () => {
	const drawn = (view: CareerFinances) =>
		limitParts({ finances: recounted(view), limit: "wages" }).map(
			({ key, value, drawn }) => [key, value, drawn],
		);

	test("over the cap, what is used is drawn up to it and the rest apart", () => {
		const over = {
			...base,
			leagueCap: { value: 3500, estimated: true, left: -500 },
		};
		expect(drawn(over)).toEqual([
			["players", 3000, 3000],
			["staff", 1000, 500],
			["over", 500, 500],
		]);
	});

	test("the part over can take more than the last one, and wages alone the whole bar", () => {
		const over = {
			...base,
			reserved: { transfers: 0, wages: 200 },
			leagueCap: { value: 2500, estimated: true, left: -1700 },
		};
		expect(drawn(over)).toEqual([
			["players", 3000, 2500],
			["staff", 1000, 0],
			["waiting", 200, 0],
			["over", 1700, 1700],
		]);
	});

	test("under it, every part is drawn as it is", () => {
		expect(drawn(base)).toEqual([
			["players", 3000, 3000],
			["staff", 1000, 1000],
			["free", 2000, 2000],
		]);
	});
});

describe("layoutFlow", () => {
	const value = fc.integer({ min: 1, max: 9_000_000 });
	const flow = fc.record({
		sources: fc.array(value, { minLength: 1, maxLength: 5 }),
		transfers: fc.array(value, { minLength: 1, maxLength: 3 }),
		wages: fc.array(value, { minLength: 1, maxLength: 4 }),
		club: value,
	});
	const placed = ({
		sources,
		transfers,
		wages,
		club,
	}: typeof flow extends fc.Arbitrary<infer T> ? T : never) => {
		const total = (values: number[]) => values.reduce((a, b) => a + b, 0);
		return layoutFlow(
			{
				sources,
				pots: [total(transfers), total(wages), club],
				uses: [
					...transfers.map((v) => ({ pot: 0, value: v })),
					...wages.map((v) => ({ pot: 1, value: v })),
				],
			},
			300,
		);
	};

	test("no two labels of a column touch, however thin their bands, and all fit", async () => {
		await fc.assert(
			fc.property(flow, (input) => {
				const { sources, pots, uses } = placed(input);
				for (const column of [sources, pots, uses]) {
					column.forEach(({ middle, y, height }, i) => {
						const next = column[i + 1];
						if (next)
							expect(next.middle - middle).toBeGreaterThanOrEqual(
								MIN_LABEL - 0.01,
							);
						expect(middle - MIN_LABEL / 2).toBeGreaterThanOrEqual(-0.01);
						expect(middle + MIN_LABEL / 2).toBeLessThanOrEqual(300.01);
						expect(y).toBeGreaterThanOrEqual(-0.01);
						expect(y + height).toBeLessThanOrEqual(300.01);
					});
				}
			}),
		);
	});

	test("every band has the same scale, and those that leave a block fill it in order", async () => {
		await fc.assert(
			fc.property(flow, (input) => {
				const { scale, sources, pots, uses } = placed(input);
				input.sources.forEach((v, i) => {
					expect(sources[i]?.height).toBeCloseTo(v * scale, 6);
				});
				const mine = uses.slice(0, input.transfers.length);
				let from = pots[0]?.y ?? Number.NaN;
				for (const use of mine) {
					expect(use.from).toBeCloseTo(from, 6);
					from += use.height;
				}
			}),
		);
	});

	test("without money there is nothing to draw", () => {
		const { scale } = layoutFlow({ sources: [], pots: [], uses: [] }, 300);
		expect(scale).toBe(0);
	});
});
