import {
	AGE_GROUPS,
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
	ROLES,
	type Role,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import {
	type DevelopmentInput,
	developPlayer,
	workEthicFactors,
} from "./development";

const flat = (value: number) =>
	Object.fromEntries(PLAYER_ATTRIBUTES.map((key) => [key, value])) as Record<
		PlayerAttribute,
		number
	>;

const withEthic = (
	attributes: Record<PlayerAttribute, number>,
	ethic: number,
) => ({
	...attributes,
	workEthic: ethic,
});

function input(overrides: Partial<DevelopmentInput> = {}): DevelopmentInput {
	return {
		role: "mid",
		age: 22,
		peak: 0,
		attributes: withEthic(flat(50), 70),
		remainders: {},
		level: 70,
		trained: 0,
		...overrides,
	};
}

const attributesArb = fc.record(
	Object.fromEntries(
		PLAYER_ATTRIBUTES.map((key) => [key, fc.integer({ min: 0, max: 100 })]),
	) as Record<PlayerAttribute, fc.Arbitrary<number>>,
);
const remaindersArb = fc.record(
	Object.fromEntries(
		PLAYER_ATTRIBUTES.map((key) => [key, fc.integer({ min: -99, max: 99 })]),
	) as Record<PlayerAttribute, fc.Arbitrary<number>>,
);
const roleArb = fc.constantFrom<Role>(...ROLES);
const peakArb = fc.integer({ min: -2, max: 2 });
const trainedArb = fc.integer({ min: 0, max: 5000 });

const change = (
	result: ReturnType<typeof developPlayer>,
	key: PlayerAttribute,
) => {
	const causes = result.causes[key];
	return causes
		? causes.age + causes.workEthic + causes.ceiling + causes.training
		: 0;
};

describe("E1 and E2: the age part by group", () => {
	test("E1: at 28 or older the mechanics group never gains from age", async () => {
		await fc.assert(
			fc.property(
				fc.integer({ min: 28, max: 40 }),
				peakArb,
				roleArb,
				attributesArb,
				trainedArb,
				(age, peak, role, attributes, trained) => {
					const result = developPlayer(
						input({ age, peak, role, attributes, trained }),
					);
					for (const key of AGE_GROUPS.mechanics) {
						expect(result.causes[key]?.age ?? 0).toBeLessThanOrEqual(0);
						expect(change(result, key)).toBeLessThanOrEqual(0);
					}
				},
			),
		);
	});

	test("E1 edge: the latest peak with the top work ethic still loses at 28", () => {
		const result = developPlayer(
			input({ age: 28, peak: 2, attributes: withEthic(flat(80), 100) }),
		);
		expect(result.causes.mechanics?.age).toBe(-100);
		expect(change(result, "mechanics")).toBeLessThan(0);
	});

	test("E2: from 20 to 28 the veterancy group never loses from age", async () => {
		await fc.assert(
			fc.property(
				fc.integer({ min: 20, max: 28 }),
				peakArb,
				roleArb,
				attributesArb,
				(age, peak, role, attributes) => {
					const result = developPlayer(input({ age, peak, role, attributes }));
					for (const key of AGE_GROUPS.veterancy) {
						expect(result.causes[key]?.age ?? 0).toBeGreaterThanOrEqual(0);
						expect(change(result, key)).toBeGreaterThanOrEqual(0);
					}
				},
			),
		);
	});

	test("E2 edge: the earliest peak with no work ethic does not lose experience at 28", () => {
		const result = developPlayer(
			input({ age: 28, peak: -2, attributes: withEthic(flat(60), 0) }),
		);
		expect(result.causes.experience?.age).toBe(50);
		expect(change(result, "experience")).toBeGreaterThan(0);
	});

	test("the support shift makes a support one year younger for the curve", () => {
		const mid = developPlayer(input({ age: 25, role: "mid" }));
		const support = developPlayer(input({ age: 25, role: "support" }));
		expect(mid.causes.mechanics?.age).toBe(-100);
		expect(support.causes.mechanics?.age).toBe(-50);
	});

	test("a late peak makes the player younger for the curve", () => {
		const result = developPlayer(input({ age: 26, peak: 2 }));
		expect(result.causes.mechanics?.age).toBe(-50);
	});
});

describe("E4: work ethic", () => {
	test("the factors stay between 0.5 and 1.5", () => {
		expect(workEthicFactors(70)).toEqual({ rise: 10_000, fall: 10_000 });
		expect(workEthicFactors(100)).toEqual({ rise: 12_500, fall: 7_500 });
		expect(workEthicFactors(10)).toEqual({ rise: 5_000, fall: 15_000 });
		expect(workEthicFactors(0)).toEqual({ rise: 5_000, fall: 15_000 });
	});

	test("more work ethic never gives less rise nor more decline", async () => {
		await fc.assert(
			fc.property(
				fc.integer({ min: 14, max: 40 }),
				peakArb,
				roleArb,
				attributesArb,
				trainedArb,
				fc.integer({ min: 0, max: 100 }),
				fc.integer({ min: 0, max: 100 }),
				(age, peak, role, attributes, trained, a, b) => {
					const [low, high] = a <= b ? [a, b] : [b, a];
					const develop = (ethic: number) =>
						developPlayer(
							input({
								age,
								peak,
								role,
								trained,
								attributes: withEthic(attributes, ethic),
							}),
						);
					const lower = develop(low);
					const higher = develop(high);
					for (const key of PLAYER_ATTRIBUTES) {
						expect(change(higher, key)).toBeGreaterThanOrEqual(
							change(lower, key),
						);
					}
				},
			),
		);
	});

	test("work ethic itself does not change with age", async () => {
		await fc.assert(
			fc.property(
				fc.integer({ min: 14, max: 40 }),
				attributesArb,
				(age, attributes) => {
					const result = developPlayer(input({ age, attributes }));
					expect(result.attributes.workEthic).toBe(attributes.workEthic);
					expect(result.causes.workEthic).toBeUndefined();
				},
			),
		);
	});

	test("the work ethic cause is kept apart from the age cause", () => {
		const result = developPlayer(
			input({ age: 27, attributes: withEthic(flat(50), 100) }),
		);
		expect(result.causes.mechanics).toEqual({
			age: -150,
			workEthic: 38,
			ceiling: 0,
			training: 0,
		});
	});
});

describe("E5: diminishing returns", () => {
	test("the rise shrinks near 100: at 85 it counts half", () => {
		const result = developPlayer(
			input({ age: 18, attributes: withEthic(flat(85), 70) }),
		);
		expect(result.causes.macro).toEqual({
			age: 250,
			workEthic: 0,
			ceiling: -125,
			training: 0,
		});
	});

	test("a value never leaves 0..100 and its remainder stays in -99..99", async () => {
		await fc.assert(
			fc.property(
				fc.integer({ min: 14, max: 40 }),
				peakArb,
				roleArb,
				attributesArb,
				remaindersArb,
				trainedArb,
				(age, peak, role, attributes, remainders, trained) => {
					const result = developPlayer(
						input({ age, peak, role, attributes, remainders, trained }),
					);
					for (const key of PLAYER_ATTRIBUTES) {
						const value = result.attributes[key];
						const rest = result.remainders[key] ?? 0;
						expect(value).toBeGreaterThanOrEqual(0);
						expect(value).toBeLessThanOrEqual(100);
						expect(rest).toBeGreaterThanOrEqual(-99);
						expect(rest).toBeLessThanOrEqual(99);
						if (value === 100) expect(rest).toBeLessThanOrEqual(0);
						if (value === 0) expect(rest).toBeGreaterThanOrEqual(0);
					}
				},
			),
		);
	});

	test("99 with the biggest rise and a full remainder stops at 100", () => {
		const result = developPlayer(
			input({
				age: 16,
				peak: 2,
				attributes: withEthic(flat(99), 100),
				remainders: { macro: 99 },
			}),
		);
		expect(result.attributes.macro).toBe(100);
		expect(result.remainders.macro).toBeUndefined();
	});

	test("1 with the biggest decline and a negative remainder stops at 0", () => {
		const result = developPlayer(
			input({
				age: 40,
				attributes: withEthic(flat(1), 0),
				remainders: { mechanics: -99 },
			}),
		);
		expect(result.attributes.mechanics).toBe(0);
		expect(result.remainders.mechanics).toBeUndefined();
	});
});

describe("E6: fractions without loss", () => {
	test("half a point a year adds one point in two years", () => {
		const first = developPlayer(input({ age: 24 }));
		expect(first.attributes.mechanics).toBe(50);
		expect(first.remainders.mechanics).toBe(-50);
		const second = developPlayer(
			input({
				age: 24,
				attributes: first.attributes,
				remainders: first.remainders,
			}),
		);
		expect(second.attributes.mechanics).toBe(49);
		expect(second.remainders.mechanics).toBeUndefined();
	});

	test("ten years in a row equal the sum of the curve", async () => {
		await fc.assert(
			fc.property(
				fc.integer({ min: 14, max: 30 }),
				fc.integer({ min: 25, max: 45 }),
				fc.constantFrom<Role>("top", "jungle", "mid", "bot"),
				(start, value, role) => {
					let attributes = withEthic(flat(value), 70);
					let remainders: DevelopmentInput["remainders"] = {};
					let curve = 0;
					for (let year = 0; year < 10; year++) {
						const result = developPlayer(
							input({ age: start + year, role, attributes, remainders }),
						);
						curve += result.causes.mechanics?.age ?? 0;
						attributes = result.attributes;
						remainders = result.remainders;
					}
					const rest = remainders.mechanics ?? 0;
					expect(attributes.mechanics * 100 + rest).toBe(value * 100 + curve);
				},
			),
		);
	});
});

describe("E9: the training hook", () => {
	test("a trained share of 0 changes nothing", () => {
		const result = developPlayer(input({ age: 29, trained: 0 }));
		for (const causes of Object.values(result.causes)) {
			expect(causes.training).toBe(0);
		}
	});

	test("a trained share of 5000 halves the decline and keeps the rise", () => {
		const result = developPlayer(input({ age: 29, trained: 5000 }));
		expect(result.causes.mechanics).toEqual({
			age: -200,
			workEthic: 0,
			ceiling: 0,
			training: 100,
		});
		expect(result.causes.experience).toEqual(
			developPlayer(input({ age: 29 })).causes.experience,
		);
	});

	test.each([-1, 5001])("a trained share of %i is rejected", (trained) => {
		expect(() => developPlayer(input({ trained }))).toThrow(RangeError);
	});
});

describe("level", () => {
	test("without visible changes the level stays the same", () => {
		const result = developPlayer(
			input({ age: 22, attributes: withEthic(flat(100), 70), level: 83 }),
		);
		expect(result.level).toBe(83);
	});

	test("the level moves by the weighted mean of the visible changes times 1.3", () => {
		// A mid of 19 shows +1 in mechanics and laning and +2 in reading and
		// veterancy; laning and veterancy keep half a point as remainder.
		const before = input({ age: 19, level: 60 });
		const result = developPlayer(before);
		const weights: Record<PlayerAttribute, number> = {
			...flat(1),
			lanes: 3,
			mechanics: 3,
			roaming: 3,
			teamfight: 3,
			waves: 3,
			positioning: 3,
			lanePressure: 3,
		};
		let total = 0;
		let sum = 0;
		for (const key of PLAYER_ATTRIBUTES) {
			total += weights[key] * (result.attributes[key] - before.attributes[key]);
			sum += weights[key];
		}
		// 55 × 1.3 / 39 is 1.83, so the level gains 2.
		expect({ total, sum }).toEqual({ total: 55, sum: 39 });
		expect(result.level).toBe(62);
	});

	test("the level stays within 0..100", () => {
		const result = developPlayer(input({ age: 15, level: 100 }));
		expect(result.level).toBe(100);
	});
});

describe("L3: development after a season without a club", () => {
	test("SoloQ saves a quarter of mechanics, and team play wears on top of age", () => {
		const year = developPlayer({ ...input({ age: 32 }), idle: true });
		for (const key of AGE_GROUPS.mechanics) {
			expect(change(year, key)).toBe(-150);
			expect(year.causes[key]?.training).toBe(50);
		}
		expect(change(year, "lanes")).toBe(-150);
		expect(change(year, "objectiveControl")).toBe(-200);
		for (const key of ["teamwork", "communication", "shotcalling"] as const)
			expect(change(year, key)).toBe(-100);
	});

	test("work ethic scales team play and the floor leaves no debt", () => {
		const attributes = { ...flat(50), workEthic: 100, communication: 0 };
		const year = developPlayer({
			...input({ age: 19, attributes, remainders: { teamwork: -30 } }),
			idle: true,
		});
		expect(change(year, "teamwork")).toBe(-75);
		expect(year.attributes.teamwork).toBe(49);
		expect(year.remainders.teamwork).toBe(-5);
		expect(year.attributes.communication).toBe(0);
		expect(year.remainders.communication).toBeUndefined();
	});

	test("no gains, even in hundredths, whatever the age and peak", async () => {
		await fc.assert(
			fc.property(
				fc.integer({ min: 16, max: 40 }),
				peakArb,
				attributesArb,
				(age, peak, attributes) => {
					const year = developPlayer({
						...input({ age, peak, attributes }),
						idle: true,
					});
					for (const key of PLAYER_ATTRIBUTES) {
						expect(change(year, key)).toBeLessThanOrEqual(0);
						expect(year.attributes[key]).toBeLessThanOrEqual(attributes[key]);
					}
				},
			),
		);
	});
});
