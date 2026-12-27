import * as fc from "fast-check";
import { expect, test } from "vitest";
import {
	AGE_GROUPS,
	AGE_ROLE_SHIFT,
	ageChanges,
	LEVEL_STRETCH,
	levelWeight,
	PLAYER_ATTRIBUTES,
	ROLES,
} from "../index";

test("the four groups partition all attributes except work ethic (D1)", () => {
	expect(AGE_GROUPS).toMatchObject({
		laning: expect.arrayContaining(["waves", "teamfight"]),
		reading: expect.arrayContaining(["roaming", "versatility"]),
		veterancy: expect.arrayContaining(["focus", "teamwork"]),
	});
	expect(Object.values(AGE_GROUPS).flat().sort()).toEqual(
		PLAYER_ATTRIBUTES.filter((key) => key !== "workEthic").sort(),
	);
});

test("annual changes use hundredths and hold at both ends of the table", () => {
	expect(ageChanges(16)).toEqual({
		mechanics: 200,
		laning: 200,
		reading: 250,
		veterancy: 250,
	});
	expect(ageChanges(27)).toEqual({
		mechanics: -150,
		laning: -100,
		reading: 0,
		veterancy: 50,
	});
	expect(ageChanges(40)).toEqual({
		mechanics: -200,
		laning: -150,
		reading: -100,
		veterancy: 0,
	});
});

test("E3: personal peaks and the support shift preserve the order of growth stops", async () => {
	expect(ROLES.map((role) => AGE_ROLE_SHIFT[role])).toEqual([0, 0, 0, 0, 1]);
	await fc.assert(
		fc.property(
			fc.integer({ min: -2, max: 2 }),
			fc.constantFrom(...ROLES),
			(peak, role) => {
				const shift = peak + AGE_ROLE_SHIFT[role];
				const ages = Array.from({ length: 25 }, (_, i) => 14 + i);
				const stopAge = (group: keyof typeof AGE_GROUPS) => {
					const stop = ages.find((age) => ageChanges(age - shift)[group] <= 0);
					if (stop === undefined)
						throw new Error(`No growth stop for ${group}`);
					return stop;
				};
				const laning = stopAge("laning");
				const reading = stopAge("reading");
				expect(stopAge("mechanics")).toBeLessThanOrEqual(laning);
				expect(laning).toBeLessThanOrEqual(reading);
				expect(reading).toBeLessThanOrEqual(stopAge("veterancy"));
			},
		),
	);
});

test("E10: focused attributes weigh three, including only six for bot", () => {
	expect(LEVEL_STRETCH).toEqual({ numerator: 13, denominator: 10 });
	for (const role of ROLES) {
		const weights = PLAYER_ATTRIBUTES.map((key) => levelWeight(role, key));
		expect(weights.filter((weight) => weight === 3)).toHaveLength(
			role === "bot" ? 6 : 7,
		);
		expect(weights.every((weight) => weight === 1 || weight === 3)).toBe(true);
	}
});
