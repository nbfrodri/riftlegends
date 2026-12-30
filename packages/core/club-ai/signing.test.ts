import { MANAGER_PROFILES, type ManagerProfile } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { max } from "../math/int";
import { rankOptions } from "./decide";
import {
	NEEDS,
	type PartingCase,
	partingLines,
	type SigningCase,
	signingLines,
} from "./signing";

// Plan 17, M1, and plan 52, F4 (#1619): what an AI club weighs of a player.

const money = fc.integer({ min: 0, max: 5_000_000 });
const signing: fc.Arbitrary<SigningCase> = fc.record({
	need: fc.constantFrom(...(Object.keys(NEEDS) as (keyof typeof NEEDS)[])),
	level: fc.integer({ min: 0, max: 100 }),
	than: fc.integer({ min: 0, max: 100 }),
	age: fc.integer({ min: 16, max: 40 }),
	years: fc.integer({ min: 1, max: 3 }),
	salary: money,
	fee: money,
	wageCap: money,
	transferBudget: money,
	forSale: fc.boolean(),
});
const totalOf = (option: SigningCase, profile: ManagerProfile = "steady") =>
	rankOptions(
		[{ id: "a", lines: signingLines(option), blocked: [] }],
		profile,
	)[0]?.total ?? 0;
const anyProfile = fc.constantFrom(...MANAGER_PROFILES);

describe("the breakdown of a signing", () => {
	it("has whole points, one line per factor and none that weighs nothing", async () => {
		await fc.assert(
			fc.property(signing, (option) => {
				const lines = signingLines(option);
				for (const { points } of lines) {
					expect(Number.isSafeInteger(points)).toBe(true);
					expect(points).not.toBe(0);
				}
				const factors = lines.map(({ factor }) => factor);
				expect(new Set(factors).size).toBe(factors.length);
			}),
		);
	});

	it("never wants a better player less, with any profile", async () => {
		await fc.assert(
			fc.property(signing, fc.nat(50), anyProfile, (option, more, profile) => {
				const better = { ...option, level: option.level + more };
				expect(totalOf(better, profile)).toBeGreaterThanOrEqual(
					totalOf(option, profile),
				);
			}),
		);
	});

	it("never wants more a player who costs more, with any profile", async () => {
		await fc.assert(
			fc.property(signing, money, anyProfile, (option, more, profile) => {
				const total = totalOf(option, profile);
				for (const dearer of [
					{ ...option, salary: option.salary + more },
					{ ...option, fee: option.fee + more },
				])
					expect(totalOf(dearer, profile)).toBeLessThanOrEqual(total);
			}),
		);
	});

	it("wants whoever is for sale more, with any profile (plan 17, K2)", async () => {
		await fc.assert(
			fc.property(signing, anyProfile, (option, profile) => {
				expect(totalOf({ ...option, forSale: true }, profile)).toBeGreaterThan(
					totalOf({ ...option, forSale: false }, profile),
				);
			}),
		);
	});

	const base: SigningCase = {
		need: "vacancy",
		level: 80,
		than: 80,
		age: 24,
		years: 1,
		salary: 100_000,
		fee: 0,
		wageCap: 1_000_000,
		transferBudget: 1_000_000,
		forSale: false,
	};
	it.each([
		[21, 3],
		[25, 2],
		[30, 1],
	])("at %i prefers a contract of %i years", (age, years) => {
		const totals = [1, 2, 3].map((length) =>
			totalOf({ ...base, age, years: length }),
		);
		expect(totals.indexOf(totals.reduce(max)) + 1).toBe(years);
	});

	it("wants an equal more for a vacancy than for a weak position", () => {
		const total = (need: SigningCase["need"]) => totalOf({ ...base, need });
		expect(total("vacancy")).toBeGreaterThan(total("renewal"));
		expect(total("renewal")).toBeGreaterThan(total("weakness"));
	});
});

describe("letting a substitute go (plan 52, K2; #1763)", () => {
	const parting: fc.Arbitrary<PartingCase> = fc.record({
		level: fc.integer({ min: 0, max: 100 }),
		than: fc.integer({ min: 0, max: 100 }),
		age: fc.integer({ min: 16, max: 40 }),
		owed: money,
		transferBudget: money,
	});
	const pointsOf = (option: PartingCase, profile: ManagerProfile) =>
		rankOptions(
			[{ id: "a", lines: partingLines(option), blocked: [] }],
			profile,
		)[0]?.total ?? 0;

	it("never prefers to lose who is better or dearer to release, with any profile", async () => {
		await fc.assert(
			fc.property(
				parting,
				fc.nat(50),
				money,
				anyProfile,
				(option, more, dearer, profile) => {
					const points = pointsOf(option, profile);
					const better = { ...option, level: option.level + more };
					expect(pointsOf(better, profile)).toBeLessThanOrEqual(points);
					const costly = { ...option, owed: option.owed + dearer };
					expect(pointsOf(costly, profile)).toBeLessThanOrEqual(points);
				},
			),
		);
	});

	it("a Youth builder keeps the young, and a Win now the veteran", () => {
		const base = { level: 70, than: 75, owed: 0, transferBudget: 1 };
		const young = { ...base, age: 18 };
		const veteran = { ...base, age: 30 };
		const gap = (profile: ManagerProfile) =>
			pointsOf(veteran, profile) - pointsOf(young, profile);
		expect(gap("youth")).toBeGreaterThan(gap("steady"));
		expect(gap("winNow")).toBeLessThan(gap("steady"));
	});
});
