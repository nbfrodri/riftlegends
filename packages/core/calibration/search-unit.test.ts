import type { Personality } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { COMPONENT_KEYS, type Turn } from "./replay";
import { calibrate, type Setup } from "./search";

// As in metric.test.ts, only meta and comfort score. Candidate a wins ties.
function turn(
	threshold: number,
	personality: Personality = "balanced",
	lower = false,
): Turn {
	const points = new Int32Array(4 * COMPONENT_KEYS.length);
	for (let i = 0; i < 4; i++) {
		const offset = i * COMPONENT_KEYS.length;
		if ((i === 0) === lower) points[offset] = threshold;
		else points[offset + 1] = 10_000;
	}
	return {
		league: "LCK",
		phase: "picks1",
		action: "pick",
		personality,
		candidates: ["a", "b", "c", "d"],
		points,
		actual: 0,
	};
}

const search = (
	train: Turn[],
	validation = train,
	start: Setup = { base: {}, own: {} },
) => calibrate({ train, validation, start, seed: 11 });

it.each([
	[12_000, false, true],
	[12_001, false, false],
	[2_500, true, true],
	[2_499, true, false],
] as const)(
	"clamps base comfort at %i (lower %s)",
	(limit, lower, accepted) => {
		const input = turn(limit, "balanced", lower);
		const base = { comfort: lower ? 4_000 : 10_000 };
		const result = search([input], [input], { base, own: {} });
		expect(result.accepted).toBe(accepted);
		expect(result.setup.base).toEqual(accepted ? { comfort: limit } : base);
	},
);

it("keeps the first strictly improving step and rejects validation ties", () => {
	const train = [turn(10_500)];
	expect(search(train).setup.base).toEqual({ comfort: 11_000 });
	for (const validation of [
		[],
		[turn(9_000)],
		[turn(10_000, "balanced", true)],
	]) {
		expect(search(train, validation)).toMatchObject({
			setup: { base: {}, own: {} },
			accepted: false,
			train: { after: { overall: { turns: 1, top3: 0, top1: 0 } } },
		});
	}
	expect(search([]).validation.after.overall).toEqual({
		turns: 0,
		top1: 0,
		top3: 0,
	});
});

const start = { base: {}, own: { comfort: { comfort: 10_000 } } };

it.each([
	[399, 12_000, false],
	[400, 12_000, true],
	[400, 12_001, false],
] as const)(
	"tunes %i personality turns at %i",
	(count, threshold, accepted) => {
		const target = turn(threshold, "comfort");
		const result = search(Array(count).fill(target), [target], start);
		expect(result.accepted).toBe(accepted);
		expect(result.setup).toEqual({
			base: {},
			own: { comfort: { comfort: accepted ? 12_000 : 10_000 } },
		});
	},
);

it.each([
	[false, 14_000, 14_001],
	[true, 7_000, 6_999],
] as const)(
	"limits successive steps relative to the original weight (lower %s)",
	(lower, edge, outside) => {
		const first = turn(lower ? 8_000 : 12_000, "comfort", lower);
		const last = turn(edge, "comfort", lower);
		const beyond = turn(outside, "comfort", lower);
		const result = search(
			[...Array(398).fill(first), last, beyond],
			[last],
			start,
		);
		expect(result.setup.own.comfort).toEqual({ comfort: edge });
		expect(result.train.after.overall).toEqual({
			turns: 400,
			top3: 399,
			top1: 399,
		});
	},
);

it("rejects a personality regression even when the base gains two hits", () => {
	const base = turn(11_000);
	const own = turn(12_000, "comfort");
	const result = search(
		[base, ...Array(400).fill(own)],
		[base, base, turn(10_000, "comfort", true)],
		start,
	);
	expect(result.setup).toEqual({ base: { comfort: 11_000 }, own: start.own });
	expect(result.validation.before.overall.top3).toBe(1);
	expect(result.validation.after.overall.top3).toBe(3);
});

it("prefers one extra top-three hit over several first places", () => {
	const promote = turn(11_000);
	const demote = turn(10_000, "balanced", true);
	// Only b can pass a, so the two demotions still count as top-three hits.
	demote.points.fill(0, 2 * COMPONENT_KEYS.length);
	const result = search([promote, demote, demote], [promote]);
	expect(result.train.before.overall).toEqual({ turns: 3, top1: 2, top3: 2 });
	expect(result.train.after.overall).toEqual({ turns: 3, top1: 1, top3: 3 });
});

it("keeps an own improvement if its validation top three ties", () => {
	const base = turn(11_000);
	const own = turn(12_000, "comfort");
	const result = search([base, ...Array(400).fill(own)], [base], start);
	expect(result.setup.own.comfort).toEqual({ comfort: 12_000 });
});
