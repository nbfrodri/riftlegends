import { STAFF_ATTRIBUTES, type StaffMember } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { expect, it } from "vitest";
import { staffPerson } from "../career/staff.fixtures";
import { staffChanges, withBirthYear } from "./aging";

const ratings = (value: number) =>
	Object.fromEntries(
		STAFF_ATTRIBUTES.map((key) => [key, value]),
	) as StaffMember["attributes"];

const growing = [
	"experience",
	"analysis",
	"macro",
	"reputation",
	"talentSpotting",
];
const fading = ["creativity", "openMindedness"] as const;

it("E6: only an unknown birth with a recorded first year is estimated", () => {
	const member = staffPerson("ana", "forge", { role: "headCoach" });
	expect(withBirthYear(member, 2021)).toMatchObject({
		birthDate: "1996",
		estimated: ["birthDate"],
	});
	expect(withBirthYear(member, undefined)).toEqual(member);
	const born = { ...member, birthDate: "1991" };
	expect(withBirthYear(born, 2021)).toEqual(born);
});

it("E1–E2: only five improve, two may fall, and every change adds up", async () => {
	await fc.assert(
		fc.property(
			fc.integer({ min: 25, max: 70 }),
			fc.integer({ min: 0, max: 100 }),
			fc.integer({ min: 0, max: 65535 }),
			(age, start, seed) => {
				const changes = staffChanges(
					ratings(start),
					age,
					seed,
					"ana",
					"balanced",
					0,
				);
				for (const key of STAFF_ATTRIBUTES) {
					const [value, years, lived] = changes[key] ?? [start, 0, 0];
					expect(value).toBe(start + years);
					expect(lived).toBe(0);
					expect(Number.isInteger(value)).toBe(true);
					expect(value).toBeGreaterThanOrEqual(0);
					expect(value).toBeLessThanOrEqual(100);
					if (growing.includes(key)) {
						expect(years).toBeGreaterThanOrEqual(
							age <= 45 && start < 100 ? 1 : 0,
						);
						expect(years).toBeLessThanOrEqual(age <= 45 ? 3 : 1);
					} else if (key === "creativity" || key === "openMindedness") {
						expect(years).toBeGreaterThanOrEqual(age >= 40 ? -2 : 0);
						expect(years).toBeLessThanOrEqual(0);
					} else expect(changes[key]).toBeUndefined();
				}
			},
		),
	);
});

it("E2: growth slows near the top and after 45", () => {
	const gain = (value: number, age: number) =>
		staffChanges(ratings(value), age, 7, "bo", "balanced", 0).analysis?.[1] ??
		0;
	expect([0, 50, 90, 100].map((n) => gain(n, 45))).toEqual([3, 2, 1, 0]);
	expect([0, 99, 100].map((n) => gain(n, 46))).toEqual([1, 0, 0]);
});

it("E3: the same pace from 40 on, halved over two years for creative styles", () => {
	const rates = new Set<number>();
	for (let seed = 0; seed < 40; seed++) {
		const at = (
			age: number,
			style: "balanced" | "flex" | "architect" | "pocket",
		) => staffChanges(ratings(70), age, seed, "cy", style, 0);
		const loss = at(40, "balanced").creativity?.[1] ?? 0;
		rates.add(loss);
		for (const key of fading) {
			expect(at(39, "balanced")[key]).toBeUndefined();
			expect(at(70, "balanced")[key]?.[1] ?? 0).toBe(loss);
			for (const style of ["pocket", "flex", "architect"] as const) {
				const first = at(40, style)[key]?.[1] ?? 0;
				const second = at(41, style)[key]?.[1] ?? 0;
				expect(first + second).toBe(loss);
				expect(first).toBeGreaterThanOrEqual(-1);
				expect(second).toBeGreaterThanOrEqual(-1);
			}
		}
	}
	expect(rates).toEqual(new Set([0, -1, -2]));
});

it("E4: the cap credits only the points left after age", () => {
	const changed = staffChanges(ratings(98), 28, 1, "cy", "meta", 4);
	expect(changed.experience).toEqual([100, 1, 1]);
	expect(changed.reputation).toEqual([100, 1, 1]);
	expect(changed.analysis).toEqual([99, 1, 0]);
	expect(staffChanges(ratings(100), 30, 2, "cy", "meta", 4)).toEqual({});
});
