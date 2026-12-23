import { expect, it } from "vitest";
import { careerFacts, decodeFact, encodeFact } from "../index";

// Plan 18, M10: the fact of a patch.

const change = {
	champion: "Azir",
	role: "mid",
	step: -8000,
	reason: "dominant",
	presence: 7200,
	picks: 90,
	wins: 48,
};
const fact = {
	type: "meta.patched",
	position: 3,
	patch: 1,
	day: 40,
	changes: [change],
};
const valid = (changes: object[], rest: object = {}) =>
	careerFacts.schema.safeParse({ ...fact, ...rest, changes }).success;

it("reads back the same patch", () => {
	expect(decodeFact(careerFacts, encodeFact(fact))).toEqual(fact);
	expect(valid([])).toBe(true);
});

it("takes only changes whose direction fits their reason", () => {
	expect(valid([{ ...change, step: 8000 }])).toBe(false);
	expect(valid([{ ...change, step: 8000, reason: "forgotten" }])).toBe(true);
	expect(valid([{ ...change, reason: "forgotten" }])).toBe(false);
	for (const step of [8000, -8000])
		expect(valid([{ ...change, step, reason: "adjustment" }])).toBe(true);
	expect(valid([{ ...change, step: 0, reason: "adjustment" }])).toBe(false);
	expect(valid([{ ...change, step: -15001 }])).toBe(false);
});

it("takes one change per champion, with figures that agree", () => {
	expect(valid([change, { ...change, role: "top" }])).toBe(false);
	expect(valid([change, { ...change, champion: "Ahri" }])).toBe(true);
	expect(valid([{ ...change, wins: 91 }])).toBe(false);
	expect(valid([{ ...change, presence: 10001 }])).toBe(false);
	expect(valid([change], { patch: 0 })).toBe(false);
});
