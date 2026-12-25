import { describe, expect, it } from "vitest";
import { marketAppraisal, marketQueries } from "../index";

// Plan 30, U6 (#1677): who estimates a value and why, without its figure.

const appraisal = {
	by: "cy",
	reasons: [
		{ part: "level", effect: "up", weight: 3 },
		{ part: "age", effect: "down", weight: 1 },
		{ part: "titles", effect: "up", weight: 2 },
		{ part: "awards", effect: "up", weight: 1 },
	],
};
const accepts = (view: object) => marketAppraisal.safeParse(view).success;

describe("market.appraisal", () => {
	it.each([{}, { by: null }, { reasons: [] }])("reads %o", (change) => {
		expect(accepts({ ...appraisal, ...change })).toBe(true);
	});

	it.each([
		{ value: 1_200_000 },
		{ quality: 66 },
		{ reasons: [{ part: "level", effect: "up", weight: 3, dollars: 900 }] },
		{ reasons: [{ part: "level", effect: "up", weight: 4 }] },
		{ reasons: [{ part: "level", effect: "up", weight: 1.5 }] },
		// The limits would tell the exact value of whoever is at one.
		{ reasons: [{ part: "limit", effect: "up", weight: 1 }] },
	])("has no place for %o", (change) => {
		expect(accepts({ ...appraisal, ...change })).toBe(false);
	});

	it("asks for a player or for someone of the staff, never both", () => {
		const params = marketQueries["market.appraisal"];
		expect(params.safeParse({ player: "rookie" }).success).toBe(true);
		expect(params.safeParse({ staff: "cy" }).success).toBe(true);
		expect(params.safeParse({ player: "rookie", staff: "cy" }).success).toBe(
			false,
		);
		expect(params.safeParse({}).success).toBe(false);
	});
});
