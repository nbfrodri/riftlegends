import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { SCALE } from "../math/fixed";
import { max } from "../math/int";
import { answerRequest } from "./request";

const ask = (reputation: number, trust: number, base = 1_000_000) =>
	answerRequest({ base, reputation, trust });

describe("asking the board for more (plan 30, A1)", () => {
	it("asks for a quarter of the yearly budget", () => {
		expect(ask(SCALE, SCALE).asked).toBe(250_000);
	});

	it.each([
		[SCALE, SCALE, 250_000, "trusted"],
		[5000, SCALE, 250_000, "trusted"],
		[4999, SCALE, 125_000, "reputation"],
		[SCALE, 4000, 125_000, "trust"],
		[1000, SCALE, 125_000, "reputation"],
		[999, SCALE, 0, "reputation"],
		[0, SCALE, 0, "reputation"],
		[SCALE, 0, 0, "trust"],
		[0, 0, 0, "reputation"],
	] as const)(
		"with reputation %i and trust %i grants %i for %s",
		(reputation, trust, granted, reason) => {
			expect(ask(reputation, trust)).toMatchObject({ granted, reason });
		},
	);

	it("A2: more reputation or more trust never gives a worse answer, in whole dollars", async () => {
		const share = fc.integer({ min: 0, max: SCALE });
		await fc.assert(
			fc.property(
				fc.nat(50_000_000),
				share,
				share,
				share,
				share,
				(base, reputation, trust, otherReputation, otherTrust) => {
					const before = ask(reputation, trust, base);
					const after = ask(
						max(reputation, otherReputation),
						max(trust, otherTrust),
						base,
					);
					expect(after.asked).toBe(before.asked);
					expect(after.granted).toBeGreaterThanOrEqual(before.granted);
					expect(after.granted).toBeLessThanOrEqual(after.asked);
					expect(Number.isSafeInteger(after.granted)).toBe(true);
				},
			),
		);
	});
});
