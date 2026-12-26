import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { max } from "../../math/int";
import {
	movedBy,
	NOTHING_RESERVED,
	type Reserved,
	reserve,
	withinCaps,
} from "./caps";
import { DILEMMAS } from "./catalogue";
import { club, input, row } from "./dilemmas.fixtures";
import type { OfferedOption } from "./offer";
import { type PastDilemma, pickDilemma } from "./pick";
import type { Effect, Family, Option, Pattern, Situation } from "./shape";

// The year's caps and rhythm over whole careers (plan 55, S2, S3 and R4; #2084).

const share = fc.integer({ min: -12, max: 12 }).map((percent) => percent * 100);
const effect: fc.Arbitrary<Effect> = fc.oneof(
	fc.record({ kind: fc.constant("transfers" as const), share }),
	fc.record({
		kind: fc.constant("transfers" as const),
		share,
		season: fc.constant("next" as const),
	}),
	fc.record({
		kind: fc.constant("wageCap" as const),
		share: fc.constantFrom(-400, -300, 300, 400),
	}),
	fc.record({
		kind: fc.constant("target" as const),
		to: fc.constantFrom("up" as const, "down" as const),
	}),
);
const effects = fc.array(effect, { maxLength: 2 });
const later: fc.Arbitrary<Option["later"]> = fc.oneof(
	fc.constant(undefined),
	fc.record({
		promise: fc.constant({ kind: "signStarter" as const }),
		kept: effects,
		broken: effects,
	}),
	fc.record({
		bet: fc.constant("qualify" as const),
		stake: fc.record({ kind: fc.constant("transfers" as const), share }),
	}),
);
const options = fc
	.array(fc.record({ effects, later }), { minLength: 2, maxLength: 3 })
	.map((list) =>
		list.map(
			({ effects, later }, n): Option => ({
				id: `option-${n}`,
				effects,
				...(later && { later }),
			}),
		),
	);
const families: Family[] = ["press", "fans", "board", "squad"];
const patterns: (Pattern | undefined)[] = [undefined, "bet", "money"];
const catalogues = (minLength: number) =>
	fc
		.array(
			fc.record({
				family: fc.constantFrom(...families),
				pattern: fc.constantFrom(...patterns),
				weight: fc.constantFrom(1 as const, 2 as const, 3 as const),
				neverRests: fc.boolean(),
				options,
			}),
			{ minLength, maxLength: 24 },
		)
		.map((rows) =>
			rows.map(
				({ pattern, neverRests, ...rest }, n): Situation =>
					row(`row-${n}`, {
						...rest,
						...(pattern && { pattern }),
						...(neverRests && { neverRests }),
					}),
			),
		);

/** `option` once its promise or bet ended one way. */
const settled = (
	{ id, effects, later }: OfferedOption,
	end: "kept" | "broken",
): OfferedOption => ({ id, effects: [...effects, ...(later?.[end] ?? [])] });

interface Opened extends PastDilemma {
	readonly weight: number;
	readonly neverRests: boolean;
}

/** Four seasons with something to ask about at every pass, `gap` days apart. */
function career(
	situations: readonly Situation[],
	seed: number,
	choices: readonly number[],
	gap: number,
) {
	const past: Opened[] = [];
	const seasons: Reserved[] = [];
	let reserved = NOTHING_RESERVED;
	for (const season of [2027, 2028, 2029, 2030]) {
		const start = season * 365;
		for (let day = start; day < start + 365; day += gap) {
			const picked = pickDilemma(
				situations,
				input({
					seed,
					past,
					reserved,
					club: club({ season, day, odds: { qualify: 4000 } }),
					events: [{ kind: "preseason", day }],
				}),
			);
			if (!picked) continue;
			const { id, family, pattern, weight, neverRests } = picked.situation;
			const choice = choices[past.length % choices.length] ?? 0;
			const option = picked.options[choice % picked.options.length];
			if (!option) throw new Error("no option");
			const end = settled(option, choice % 2 ? "kept" : "broken");
			reserved = reserve(reserved, end);
			past.push({
				situation: id,
				family,
				...(pattern && { pattern }),
				season,
				day,
				weight,
				neverRests: neverRests ?? false,
			});
		}
		seasons.push(reserved);
		reserved = { this: reserved.next, next: NOTHING_RESERVED.next };
	}
	return { past, seasons };
}

const careers = [
	catalogues(12),
	fc.nat(),
	fc.array(fc.nat(99), { minLength: 1, maxLength: 20 }),
	fc.constantFrom(5, 7, 12),
] as const;

describe("whole careers", () => {
	it("keep the rhythm (S2, S3)", async () => {
		let most = 0;
		await fc.assert(
			fc.property(...careers, (situations, seed, choices, gap) => {
				const { past } = career(situations, seed, choices, gap);
				for (const [index, one] of past.entries()) {
					const [last, before] = [past[index - 1], past[index - 2]];
					if (last) expect(one.day - last.day).toBeGreaterThanOrEqual(7);
					// After a whole season without it, neither rests any more.
					const resting = [last, before].map((other) =>
						other && one.season - other.season < 2 ? other : undefined,
					);
					expect(resting[0]?.family).not.toBe(one.family);
					if (one.pattern)
						expect(resting.map((other) => other?.pattern)).not.toContain(
							one.pattern,
						);
					const again = past
						.slice(0, index)
						.filter(({ situation }) => situation === one.situation)
						.at(-1);
					if (again && !one.neverRests)
						expect(one.season - again.season).toBeGreaterThanOrEqual(2);
				}
				for (const season of [2027, 2028, 2029, 2030]) {
					const year = past.filter((one) => one.season === season);
					most = year.length > most ? year.length : most;
					expect(year.length).toBeLessThanOrEqual(10);
					if (year.length === 10) expect(year.at(-1)?.weight).toBe(3);
				}
			}),
			{ seed: 1, numRuns: 20 },
		);
		// The careers do reach the cap: the property is not empty.
		expect(most).toBe(10);
	});

	it("are never locked out for more than a season", async () => {
		// Any catalogue whose dilemmas can happen, even with one family.
		const possible = catalogues(1).map((rows) =>
			rows.map((one) => ({ ...one, options: row("any").options })),
		);
		const [, seed, choices, gap] = careers;
		await fc.assert(
			fc.property(
				possible,
				seed,
				choices,
				gap,
				(situations, seed, choices, gap) => {
					const seasons = career(situations, seed, choices, gap).past.map(
						({ season }) => season,
					);
					const waits = seasons.map(
						(season, n) => season - (seasons[n - 1] ?? 2027),
					);
					expect(seasons).toContain(2027);
					expect(seasons.at(-1)).toBeGreaterThanOrEqual(2029);
					expect(waits.reduce(max, 0)).toBeLessThanOrEqual(2);
				},
			),
			{ numRuns: 20 },
		);
	});

	it("never go over the caps of a season or of the next (R4)", async () => {
		await fc.assert(
			fc.property(...careers, (situations, seed, choices, gap) => {
				for (const { this: now, next } of career(situations, seed, choices, gap)
					.seasons)
					for (const { transfers, wageCap, target } of [now, next]) {
						// All settled: what moved is one figure, not a range.
						expect(transfers.low).toBe(transfers.high);
						expect(transfers.high).toBeLessThanOrEqual(1500);
						expect(transfers.low).toBeGreaterThanOrEqual(-1500);
						expect(wageCap.high).toBeLessThanOrEqual(500);
						expect(wageCap.low).toBeGreaterThanOrEqual(-500);
						expect(target.high).toBeLessThanOrEqual(1);
					}
			}),
			{ numRuns: 20 },
		);
	});
});

describe("the room is taken when it opens (R4)", () => {
	const money = (share: number, season?: "next"): Effect => ({
		kind: "transfers",
		share,
		...(season && { season }),
	});
	const offered = (situation: Situation, reserved = NOTHING_RESERVED) =>
		pickDilemma(
			[situation],
			input({ reserved, events: [{ kind: "preseason", day: 1000 }] }),
		)?.options;
	const withOption = (option: Option) =>
		row("a", { options: [...row("a").options, option] });
	const advance = { id: "x", effects: [money(1000), money(-1200, "next")] };
	const winNow = { id: "y", effects: [money(200), money(-400, "next")] };

	it("leaves out a second debt that does not fit the next season", () => {
		const first = offered(withOption(advance))?.at(-1);
		if (!first) throw new Error("not offered");
		const after = reserve(NOTHING_RESERVED, first);
		const ids = offered(withOption(winNow), after)?.map(({ id }) => id);
		expect(ids).toEqual(["spend", "save"]);
	});

	it("counts the worst and the best end, without offsetting them", () => {
		const promise: Option = {
			id: "word",
			later: {
				promise: { kind: "signStarter" },
				kept: [money(1000, "next")],
				broken: [money(-600, "next")],
			},
		};
		const word = offered(withOption(promise))?.at(-1);
		if (!word) throw new Error("not offered");
		expect(movedBy(word).next.transfers).toEqual({ low: -600, high: 1000 });
		const taken = reserve(NOTHING_RESERVED, word);
		for (const share of [600, -1000])
			expect(
				offered(withOption({ id: "z", effects: [money(share, "next")] }), taken)
					?.length,
			).toBe(2);
		for (const share of [500, -900])
			expect(
				offered(withOption({ id: "z", effects: [money(share, "next")] }), taken)
					?.length,
			).toBe(3);
	});

	it("counts a rise that goes back at its most and as nothing", () => {
		const loan: Option = {
			id: "loan",
			effects: [{ kind: "wageCap", share: 400, until: "splitWindow" }],
		};
		const lent = offered(withOption(loan))?.at(-1);
		if (!lent) throw new Error("not offered");
		expect(movedBy(lent).this.wageCap).toEqual({ low: 0, high: 400 });
		// It is no room for a cut: that one stays when the rise is gone.
		const cut = {
			...lent,
			effects: lent.effects.map((effect) => ({ ...effect, share: -500 })),
		};
		const after = reserve(reserve(NOTHING_RESERVED, lent), cut);
		expect(after.this.wageCap.low).toBe(-500);
	});

	it("does not clip a figure to what is left", () => {
		const taken = reserve(NOTHING_RESERVED, {
			id: "z",
			effects: [
				{ kind: "transfers", season: "this", amount: 320_000, share: 800 },
			],
		});
		const ids = (reserved: Reserved) =>
			pickDilemma(DILEMMAS, input({ reserved }))?.options.map(({ id }) => id);
		expect(ids(NOTHING_RESERVED)).toEqual(["accept", "no-advance", "wages"]);
		expect(ids(taken)).toEqual(["no-advance", "wages"]);
	});

	it("changes the objective once a season", () => {
		const changed = reserve(NOTHING_RESERVED, {
			id: "z",
			effects: [{ kind: "target", target: "top4", harder: true }],
		});
		expect(withinCaps(changed)).toBe(true);
		expect(
			pickDilemma(DILEMMAS, input({ reserved: changed }))?.options.map(
				({ id }) => id,
			),
		).toEqual(["no-advance", "wages"]);
	});
});
