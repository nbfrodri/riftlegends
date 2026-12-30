import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { abs, type Fixed, mul } from "../../math";
import { matchSetup } from "../fixtures/setup";
import { createMatch } from "../state";
import { goldCauses, goldLead as leadIn, usefulGold } from "./gold";

/** The same value in every kind of contest. */
const everywhere = (points: number) => ({
	lane: points,
	jungle: points,
	fight: points,
	objective: points,
	siege: points,
});
const rules = {
	fullBuildGold: 17_000,
	goldOverflow: 1000,
	goldLeadPoints: everywhere(3_400_000),
	goldMaxPoints: everywhere(250_000),
};
/** The lead in a fight: with these rules, the same as in any other contest. */
const goldLead = (
	blue: readonly number[],
	red: readonly number[],
	own: typeof rules,
) => leadIn(blue, red, own, "fight");
const five = (gold: number) => [gold, gold, gold, gold, gold];
const golds = fc.array(fc.integer({ min: 0, max: 40_000 }), {
	minLength: 5,
	maxLength: 5,
});

describe("G2 · relative gold lead", () => {
	it("is zero with equal gold or no gold", () => {
		expect(goldLead(five(9000), five(9000), rules)).toBe(0);
		expect(goldLead(five(0), five(0), rules)).toBe(0);
	});

	it("is antisymmetric and bounded by the cap", async () => {
		await fc.assert(
			fc.property(golds, golds, (a, b) => {
				const lead = goldLead(a, b, rules);
				// Sum, not toBe(-lead): Object.is tells -0 from 0.
				expect(goldLead(b, a, rules) + lead).toBe(0);
				expect(abs(lead)).toBeLessThanOrEqual(rules.goldMaxPoints.fight);
			}),
			// Equal gold gives no lead either way; it failed on Windows CI
			// because the random runs rarely draw it.
			{ examples: [[five(9000), five(9000)]] },
		);
	});

	it("grows with the gold of the leader", async () => {
		await fc.assert(
			fc.property(
				golds,
				golds,
				fc.integer({ min: 0, max: 4 }),
				fc.integer({ min: 1, max: 5000 }),
				(a, b, i, more) => {
					const richer = a.map((g, j) => (j === i ? g + more : g));
					expect(goldLead(richer, b, rules)).toBeGreaterThanOrEqual(
						goldLead(a, b, rules),
					);
				},
			),
		);
	});

	it("weighs the same absolute gap more with less total gold", () => {
		const early = goldLead(
			[5000, 0, 0, 0, 0].map((g) => g + 4000),
			five(4000),
			rules,
		);
		const late = goldLead(
			[5000, 0, 0, 0, 0].map((g) => g + 12_000),
			five(12_000),
			rules,
		);
		expect(early).toBeGreaterThan(late);
		expect(late).toBeGreaterThan(0);
	});

	it("matches the hand calculation of K4: 3,000 over about 102,000", () => {
		// 3,000 / 102,000 = 294 fixed; 294 * 340 = 99,960 points.
		expect(goldLead(five(10_500), five(9900), rules)).toBe(99_960);
	});

	it("caps one player holding all the gold", () => {
		expect(goldLead([40_000, 0, 0, 0, 0], five(0), rules)).toBe(
			rules.goldMaxPoints.fight,
		);
	});

	it("rounds half to even", () => {
		// A lead of 2 over a total of 8 is 2,500 fixed.
		const lead = (points: number) =>
			goldLead([5, 0, 0, 0, 0], [3, 0, 0, 0, 0], {
				...rules,
				goldLeadPoints: everywhere(points),
			});
		expect(lead(2)).toBe(0); // 0.5
		expect(lead(6)).toBe(2); // 1.5
		expect(lead(10)).toBe(2); // 2.5
	});
});

describe("G3 · saturation at the full build", () => {
	it("counts gold up to the full build in full and the rest at the overflow", () => {
		expect(usefulGold(17_000, rules)).toBe(17_000);
		expect(usefulGold(17_001, rules)).toBe(17_000);
		expect(usefulGold(18_000, rules)).toBe(17_100);
		expect(usefulGold(0, rules)).toBe(0);
	});

	it("the same gap moves the lead less once the leader is saturated", () => {
		const open = goldLead(five(12_000), five(9000), rules);
		const full = goldLead(five(20_000), five(17_000), rules);
		expect(full).toBeLessThan(open);
	});

	it("barely changes when every player is above the full build", () => {
		const lead = goldLead(five(30_000), five(25_000), rules);
		expect(lead).toBeLessThan(60_000);
		expect(lead).toBeGreaterThanOrEqual(0);
	});

	it("one player just over the threshold adds almost nothing", () => {
		const at = goldLead([17_000, 9000, 9000, 9000, 9000], five(9000), rules);
		const over = goldLead([17_001, 9000, 9000, 9000, 9000], five(9000), rules);
		expect(over - at).toBeLessThanOrEqual(1);
	});

	it("a lower full build saturates the same gap earlier", () => {
		const roomy = goldLead(five(11_000), five(10_000), rules);
		const tight = goldLead(five(11_000), five(10_000), {
			...rules,
			fullBuildGold: 10_000,
		});
		expect(tight).toBeLessThan(roomy);
	});

	it("rounds the overflow half to even, like the fixed-point product", async () => {
		await fc.assert(
			fc.property(
				fc.integer({ min: 17_000, max: 60_000 }),
				fc.integer({ min: 0, max: 10_000 }),
				(gold, goldOverflow) => {
					const over = gold - rules.fullBuildGold;
					expect(usefulGold(gold, { ...rules, goldOverflow })).toBe(
						rules.fullBuildGold + mul(over as Fixed, goldOverflow as Fixed),
					);
				},
			),
		);
	});

	it("follows a changed threshold and overflow", () => {
		expect(usefulGold(20_000, { ...rules, fullBuildGold: 10_000 })).toBe(
			11_000,
		);
		expect(usefulGold(20_000, { ...rules, goldOverflow: 0 })).toBe(17_000);
		expect(usefulGold(20_000, { ...rules, goldOverflow: 10_000 })).toBe(20_000);
	});

	it("the carry saturates before the rest", () => {
		const unequal = goldLead(
			[30_000, 8000, 8000, 8000, 8000],
			five(10_000),
			rules,
		);
		const flat = goldLead(five(12_400), five(10_000), rules);
		expect(unequal).toBeLessThan(flat);
	});
});

describe("G2 · gold weighs by the kind of contest (#1926)", () => {
	const own = {
		...rules,
		goldLeadPoints: {
			lane: 1_000_000,
			jungle: 2_000_000,
			fight: 5_000_000,
			objective: 6_000_000,
			siege: 4_000_000,
		},
		goldMaxPoints: {
			lane: 100_000,
			jungle: 200_000,
			fight: 500_000,
			objective: 600_000,
			siege: 400_000,
		},
	};

	it.each(Object.entries(own.goldLeadPoints))(
		"the same lead is worth its own points in a %s",
		(contest, points) => {
			// 3,000 / 102,000 = 294 fixed.
			const lead = leadIn(
				five(10_500),
				five(9900),
				own,
				contest as keyof typeof own.goldLeadPoints,
			);
			expect(lead).toBe((294 * points) / 10_000);
		},
	);

	it.each(Object.entries(own.goldMaxPoints))(
		"a %s has its own cap",
		(contest, cap) => {
			const kind = contest as keyof typeof own.goldMaxPoints;
			expect(leadIn(five(9000), five(0), own, kind)).toBe(cap);
			expect(leadIn(five(0), five(9000), own, kind)).toBe(-cap);
		},
	);
});

describe("G2 · before 20:00 gold weighs less, as with the pros (#1301)", () => {
	const start = createMatch(matchSetup());
	const ahead = {
		...start,
		blue: { ...start.blue, paid: five(10_500) },
		red: { ...start.red, paid: five(9500) },
	};
	type Contest = Parameters<typeof goldCauses>[1];
	const pointsAt = (minute: number, contest: Contest) =>
		goldCauses({ ...ahead, minute }, contest).reduce(
			(sum, { points }) => sum + points,
			0,
		);

	// The pros' slopes until 15:00, until 20:00 and in use from there, in tenths of M points.
	it.each([
		["fight", 249, 332, 570],
		["siege", 259, 318, 493],
		["objective", 244, 496, 619],
	] as const)(
		"a lead in a %s is worth the pros'",
		(contest, early, middle, late) => {
			// Blue has 5 % more of the gold of both.
			const near = (minute: number, points: number) =>
				expect(abs(pointsAt(minute, contest) - points * 5000)).toBeLessThan(
					10_000,
				);
			near(1, early);
			near(15, early);
			near(16, middle);
			near(20, middle);
			near(21, late);
			near(40, late);
		},
	);

	it.each(["lane", "jungle"] as const)(
		"a lead in a %s is worth the same all game",
		(contest) => {
			expect(pointsAt(3, contest)).toBe(pointsAt(30, contest));
			expect(pointsAt(17, contest)).toBe(pointsAt(30, contest));
		},
	);

	it("mirrors blue and red", () => {
		const mirrored = {
			...ahead,
			minute: 10,
			blue: ahead.red,
			red: ahead.blue,
		};
		const [cause] = goldCauses(mirrored, "fight");
		expect(cause?.points).toBe(-pointsAt(10, "fight"));
	});
});
