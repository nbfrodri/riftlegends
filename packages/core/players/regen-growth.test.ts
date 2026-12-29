import { AGE_GROUPS, PLAYER_ATTRIBUTES, ROLES } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { abs, max } from "../math/int";
import { deriveSeed, idWords } from "../rng/seeds";
import { effectiveAge } from "./age";
import { type DevelopmentInput, developPlayer } from "./development";
import {
	attributesArb,
	change,
	flat,
	input,
	peakArb,
	remaindersArb,
	roleArb,
	withEthic,
} from "./development.fixtures";

// Plan 16 (regens), C1 to C4 (#1691): until the effective age of 24 a regen
// closes part of the gap to his hidden potential, on top of the age curve.

type Growth = NonNullable<DevelopmentInput["growth"]>;

const soloQueue = (potential: number): Growth => ({
	potential,
	minutes: "soloQueue",
});
const regen = (overrides: Partial<DevelopmentInput> = {}) =>
	input({ age: 18, level: 58, growth: soloQueue(72), ...overrides });
const withoutGrowth = ({ growth: _, ...rest }: DevelopmentInput) =>
	developPlayer(rest);

const minutesArb = fc.constantFrom<Growth["minutes"]>(
	"soloQueue",
	"substitute",
	"starter",
);
const ratingArb = fc.integer({ min: 0, max: 100 });
const growthArb = fc.record({
	potential: fc.integer({ min: 45, max: 95 }),
	minutes: minutesArb,
	youthDevelopment: ratingArb,
});
const youngArb = fc.record({
	age: fc.integer({ min: 16, max: 26 }),
	peak: peakArb,
	role: roleArb,
	attributes: attributesArb,
	remainders: remaindersArb,
	level: fc.integer({ min: 40, max: 90 }),
	growth: growthArb,
});
/** Far enough from his potential for a year never to reach it. */
const farArb = youngArb.map((young) => ({
	...young,
	level: young.growth.potential - 40,
}));

describe("C1: part of the gap each year until 24", () => {
	test("the growth comes on top of an unchanged age curve, told apart", () => {
		const year = developPlayer(regen());
		const curve = withoutGrowth(regen());
		for (const key of Object.values(AGE_GROUPS).flat()) {
			const { growth, ...rest } = year.causes[key] ?? {};
			expect(growth).toBeGreaterThan(0);
			expect(rest).toEqual(curve.causes[key]);
		}
		expect(year.causes.workEthic).toBeUndefined();
		expect(year.level).toBeGreaterThan(curve.level);
	});

	test("a starter with no coach closes a quarter of the gap", () => {
		// The age of 24 leaves the curve out of the level but for the veterancy.
		const year = regen({
			age: 24,
			growth: { potential: 78, minutes: "starter" },
		});
		expect(developPlayer(year).level - withoutGrowth(year).level).toBe(5);
	});

	test("it stops after the effective age of 24", async () => {
		await fc.assert(
			fc.property(farArb, (young) => {
				const year = developPlayer(input(young));
				const grows = Object.values(year.causes).some(
					(causes) => causes.growth !== undefined,
				);
				if (effectiveAge(young) > 24) {
					expect(year).toEqual(withoutGrowth(input(young)));
				} else expect(grows).toBe(true);
			}),
		);
	});

	test.each([72, 60])("at or over his potential (%i) only the curve", (top) => {
		const at = regen({ level: 72, growth: soloQueue(top) });
		expect(developPlayer(at)).toEqual(withoutGrowth(at));
	});

	test("a year without a club after competing gives no rise at all (L3)", () => {
		const idle = regen({ idle: true });
		expect(developPlayer(idle)).toEqual(withoutGrowth(idle));
	});
});

describe("C2: ethic, minutes and the coach never give less", () => {
	const betterArb = fc.record({
		ethics: fc.tuple(ratingArb, ratingArb),
		youth: fc.tuple(ratingArb, ratingArb),
		minutes: fc.tuple(minutesArb, minutesArb),
	});
	const ORDER = ["soloQueue", "substitute", "starter"] as const;
	/** The same year with the worse and the better of each pair. */
	const bothYears = (
		young: typeof youngArb extends fc.Arbitrary<infer Y> ? Y : never,
		better: typeof betterArb extends fc.Arbitrary<infer B> ? B : never,
	) => {
		const ethics = [...better.ethics].sort((a, b) => a - b);
		const youth = [...better.youth].sort((a, b) => a - b);
		const minutes = [...better.minutes].sort(
			(a, b) => ORDER.indexOf(a) - ORDER.indexOf(b),
		);
		const year = (at: 0 | 1) =>
			developPlayer(
				input({
					...young,
					attributes: withEthic(young.attributes, ethics[at] ?? 0),
					growth: {
						potential: young.growth.potential,
						youthDevelopment: youth[at] ?? 0,
						minutes: minutes[at] ?? "soloQueue",
					},
				}),
			);
		return [year(0), year(1)] as const;
	};

	test("no attribute grows less", async () => {
		await fc.assert(
			fc.property(farArb, betterArb, (young, better) => {
				const [worse, best] = bothYears(young, better);
				for (const key of PLAYER_ATTRIBUTES) {
					expect(best.causes[key]?.growth ?? 0).toBeGreaterThanOrEqual(
						worse.causes[key]?.growth ?? 0,
					);
				}
			}),
		);
	});

	test("nor does he end the year with less level, however near his potential", async () => {
		await fc.assert(
			fc.property(youngArb, betterArb, (young, better) => {
				const [worse, best] = bothYears(young, better);
				expect(best.level).toBeGreaterThanOrEqual(worse.level);
			}),
			{ numRuns: 500 },
		);
	});

	test("each of them gives more, and no coach is the base value", () => {
		const growthOf = (growth: Partial<Growth>, ethic = 70) =>
			developPlayer(
				regen({
					attributes: withEthic(flat(50), ethic),
					growth: { ...soloQueue(90), ...growth },
				}),
			).causes.macro?.growth ?? 0;
		const base = growthOf({});
		expect(growthOf({ youthDevelopment: 0 })).toBe(base);
		expect(growthOf({ youthDevelopment: 80 })).toBeGreaterThan(base);
		expect(growthOf({ minutes: "substitute" })).toBeGreaterThan(base);
		expect(growthOf({ minutes: "starter" })).toBeGreaterThan(
			growthOf({ minutes: "substitute" }),
		);
		expect(growthOf({}, 90)).toBeGreaterThan(base);
	});
});

describe("C3: never past the potential nor 100", () => {
	test("the level only passes the potential where the curve alone does", async () => {
		await fc.assert(
			fc.property(youngArb, (young) => {
				const year = developPlayer(input(young));
				const curve = withoutGrowth(input(young));
				expect(year.level).toBeLessThanOrEqual(
					max(young.growth.potential, curve.level),
				);
				expect(year.level).toBeGreaterThanOrEqual(curve.level);
				for (const key of PLAYER_ATTRIBUTES) {
					expect(year.attributes[key]).toBeLessThanOrEqual(100);
				}
			}),
			{ numRuns: 500 },
		);
	});

	test("the best care stops at a potential of 95, and does reach it", () => {
		const year = developPlayer(
			regen({
				level: 90,
				attributes: withEthic(flat(60), 100),
				growth: { potential: 95, minutes: "starter", youthDevelopment: 100 },
			}),
		);
		expect(year.level).toBe(95);
	});

	test("the growth shares the ceiling of the curve: at 85 it counts half", () => {
		const macro = { ...flat(50), macro: 85 };
		const at = (attributes: typeof macro) =>
			developPlayer(regen({ attributes })).causes.macro?.growth ?? 0;
		expect(abs(at(macro) * 2 - at(flat(50)))).toBeLessThanOrEqual(1);
	});

	test("it goes to the mechanics first and to the veterancy last", () => {
		const share = (age: number) => {
			const { causes } = developPlayer(regen({ age }));
			return {
				mechanics: causes.mechanics?.growth ?? 0,
				veterancy: causes.composure?.growth ?? 0,
			};
		};
		const [young, old] = [share(17), share(24)];
		expect(young.mechanics).toBeGreaterThan(young.veterancy);
		expect(old.veterancy).toBeGreaterThan(old.mechanics);
		expect(old.mechanics).toBeGreaterThan(0);
	});
});

describe("C4: who has no potential develops as before", () => {
	/** Every kind of year of the curve, as text. */
	const years = () =>
		ROLES.flatMap((role) =>
			[16, 18, 20, 21, 23, 24, 26, 29, 33].flatMap((age) =>
				[0, 55, 70, 100].flatMap((ethic) =>
					[false, true].map((idle) =>
						developPlayer(
							input({
								role,
								age,
								idle,
								peak: (age % 5) - 2,
								attributes: withEthic(flat(40 + age + (ethic % 7)), ethic),
								remainders: { macro: age, lanes: -ethic },
								trained: age * 100,
							}),
						),
					),
				),
			),
		);

	test("byte for byte, as they did before the regens grew (#1432)", () => {
		const hash = years().reduce(
			(seed, year) => deriveSeed(seed, 0, ...idWords(JSON.stringify(year))),
			0,
		);
		expect(hash).toBe(639_635_743);
	});

	test("their breakdown says nothing of a growth", () => {
		for (const { causes } of years()) {
			for (const cause of Object.values(causes)) {
				expect(cause).not.toHaveProperty("growth");
			}
		}
	});

	test("nor does the result of a regen say what his potential is", () => {
		expect(Object.keys(developPlayer(regen())).sort()).toEqual(
			Object.keys(withoutGrowth(regen())).sort(),
		);
	});
});

test("the hundredths told are the ones applied", async () => {
	await fc.assert(
		fc.property(youngArb, (young) => {
			const year = developPlayer(input(young));
			for (const key of PLAYER_ATTRIBUTES) {
				if (year.attributes[key] === 100 || year.attributes[key] === 0)
					continue;
				const before =
					young.attributes[key] * 100 + (young.remainders[key] ?? 0);
				const after = year.attributes[key] * 100 + (year.remainders[key] ?? 0);
				expect(after - before).toBe(change(year, key));
			}
		}),
	);
});
