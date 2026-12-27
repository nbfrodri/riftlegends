import * as fc from "fast-check";
import { expect, it } from "vitest";
import { SMALL_SAMPLE, type Tier } from "../../packages/core/pipeline.ts";
import { rankPower, rankTiers } from "./champion-presence.ts";

const order: Tier[] = ["S+", "S", "A", "B", "C", "D"];
const quota = { "S+": 3, S: 8, A: 17, B: 27, C: 30, D: 15 } as const;

const rows = fc
	.uniqueArray(fc.string({ minLength: 1, maxLength: 6 }), {
		minLength: 1,
		maxLength: 120,
	})
	.chain((ids) =>
		fc.tuple(
			fc.constant(ids),
			fc.array(fc.integer({ min: 0, max: 40 }), {
				minLength: ids.length,
				maxLength: ids.length,
			}),
		),
	)
	.map(([ids, scores]) =>
		ids.map((id, i) => ({ id, score: scores[i] ?? 0, samples: 1000 })),
	);

it("assigns each role by quota, in score order, ties broken by id", async () => {
	await fc.assert(
		fc.property(rows, (input) => {
			const tiers = rankTiers(input);
			const sorted = [...input].sort(
				(a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
			);
			const indexes = sorted.map(({ id }) =>
				order.indexOf(tiers.get(id) ?? "D"),
			);
			// Better score never gets a worse tier.
			expect(indexes).toEqual([...indexes].sort((a, b) => a - b));
			// Counts follow the cumulative quotas within one champion.
			let cumulative = 0;
			let boundary = 0;
			for (const tier of order) {
				cumulative += quota[tier];
				const next = Math.floor((input.length * cumulative + 50) / 100);
				const count = indexes.filter((i) => order[i] === tier).length;
				expect(count).toBe(next - boundary);
				boundary = next;
			}
		}),
	);
});

it("gives the documented counts for 280 champions", () => {
	const input = Array.from({ length: 280 }, (_, i) => ({
		id: `c${String(i).padStart(3, "0")}`,
		score: 280 - i,
		samples: 1000,
	}));
	const counts = new Map<Tier, number>();
	for (const tier of rankTiers(input).values())
		counts.set(tier, (counts.get(tier) ?? 0) + 1);
	expect(order.map((tier) => counts.get(tier))).toEqual([
		8, 23, 47, 76, 84, 42,
	]);
});

it("breaks ties by id", () => {
	const input = ["b", "a", "c"].map((id) => ({ id, score: 5, samples: 1000 }));
	const tiers = rankTiers(input);
	expect([tiers.get("a"), tiers.get("b"), tiers.get("c")]).toEqual([
		"A",
		"B",
		"C",
	]);
});

it("never puts a small sample above B", async () => {
	await fc.assert(
		fc.property(rows, (input) => {
			const small = input.map((row, i) => ({
				...row,
				samples: i % 2 ? SMALL_SAMPLE - 1 : 1000,
			}));
			const tiers = rankTiers(small);
			for (const row of small.filter(({ samples }) => samples < SMALL_SAMPLE))
				expect(order.indexOf(tiers.get(row.id) ?? "D")).toBeGreaterThanOrEqual(
					order.indexOf("B"),
				);
		}),
	);
});

const byPower = (
	ranked: ReadonlyMap<string, { tier: Tier; power: number }>,
): Map<string, Tier> =>
	rankTiers(
		[...ranked].map(([id, { power }]) => ({ id, score: power, samples: 1000 })),
	);

it("M1: sorting the published power by quota gives exactly the published tier (#992)", async () => {
	await fc.assert(
		fc.property(
			rows,
			fc.array(fc.boolean(), { maxLength: 120 }),
			(input, small) => {
				// Half of the rows at most have a small sample, so the quotas above B fill.
				const mixed = input.map((row, i) => ({
					...row,
					score: row.score / 3,
					samples: small[i] && i % 2 ? SMALL_SAMPLE - 1 : 1000,
				}));
				const ranked = rankPower(mixed);
				expect(byPower(ranked)).toEqual(
					new Map([...ranked].map(([id, { tier }]) => [id, tier])),
				);
				expect(
					new Map([...ranked].map(([id, { tier }]) => [id, tier])),
				).toEqual(rankTiers(mixed));
				for (const { power } of ranked.values()) {
					expect(Number.isInteger(power)).toBe(true);
					expect(power).toBeGreaterThanOrEqual(0);
					expect(power).toBeLessThanOrEqual(10000);
				}
			},
		),
	);
});

it("publishes power as the presence score in fixed point, keeping the order inside each tier", () => {
	const ranked = rankPower([
		{ id: "a", score: 41.23456, samples: 1000 },
		{ id: "b", score: 12.5, samples: 1000 },
		{ id: "c", score: 0.1, samples: 0 },
	]);
	expect([...ranked.values()].map(({ power }) => power)).toEqual([
		4123, 1250, 10,
	]);
});

it("a small sample gives its place above B to the next sampled champion, so the quotas hold", () => {
	const input = Array.from({ length: 40 }, (_, i) => ({
		id: `c${String(i).padStart(2, "0")}`,
		score: 40 - i,
		samples: i === 0 ? SMALL_SAMPLE - 1 : 1000,
	}));
	const ranked = rankPower(input);
	const tierOf = (id: string) => ranked.get(id)?.tier;
	// 40 champions: 1 S+, 3 S, 7 A; the small sample drops to the first B slot.
	expect(tierOf("c01")).toBe("S+");
	expect(tierOf("c11")).toBe("A");
	expect(tierOf("c00")).toBe("B");
	expect(byPower(ranked).get("c00")).toBe("B");
	// Its power drops just below the last champion above B.
	expect(ranked.get("c00")?.power).toBeLessThan(ranked.get("c11")?.power ?? 0);
});
