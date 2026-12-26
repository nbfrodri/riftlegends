import { careerFacts, encodeFact, ROLES } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { beforeAll, describe, expect, it } from "vitest";
import { loadRealContent, packagedDraftContent } from "../content";
import { abs, clamp, idiv } from "../math/int";
import type { Emitted } from "../server/dispatcher";
import { applyPatch, type Patch } from "./patch";
import { playedPatch } from "./patch.fixtures";
import { patchCandidates } from "./patch-candidates";
import { countGames, NO_GAMES } from "./patch-stats";
import { type MetaState, metaTiers, patchZero, tierCountsIn } from "./power";
import { metaReading } from "./reading";
import { NEUTRAL_STYLE } from "./region-style";
import { tierSteps } from "./tier-steps";

// Plan 18, M4 to M8: the patches of a career.

const real = loadRealContent().draft.champions;
const zero = patchZero(real);
const played = (facts: readonly Emitted[]) => countGames(NO_GAMES, facts);

/** The games of patch 0, which most tests share. */
let stats: ReturnType<typeof played>;
beforeAll(() => {
	stats = played(playedPatch(zero, real, 11, 450));
});

const patchOf = (careerSeed: number, meta: MetaState = zero, seen = stats) =>
	applyPatch({ careerSeed, day: 40, meta, stats: seen }, real);
const seed = fc.integer({ min: 0, max: 0xffffffff });
const reasonsOf = ({ changes }: Patch["fact"], reason: string) =>
	changes.filter((change) => change.reason === reason);

describe("a patch (M4, M7)", () => {
	it("is the same with the same seed and games, and another with others", () => {
		expect(patchOf(7)).toEqual(patchOf(7));
		expect(patchOf(8).fact).not.toEqual(patchOf(7).fact);
		const others = played(playedPatch(zero, real, 12, 450));
		expect(patchOf(7, zero, others).fact).not.toEqual(patchOf(7).fact);
	});

	it("takes two careers with the same games to different metas", () => {
		const tiers = (careerSeed: number) =>
			metaTiers(patchOf(careerSeed).meta, real);
		expect(tiers(7)).not.toEqual(tiers(8));
	});

	it("changes from 8 to 14 champions, once each and within its size", async () => {
		const sizes = new Set<number>();
		await fc.assert(
			fc.property(seed, (careerSeed) => {
				const { changes } = patchOf(careerSeed).fact;
				sizes.add(changes.length);
				expect(changes.length).toBeGreaterThanOrEqual(8);
				expect(changes.length).toBeLessThanOrEqual(14);
				expect(new Set(changes.map(({ champion }) => champion)).size).toBe(
					changes.length,
				);
				for (const { step } of changes) {
					expect(abs(step)).toBeGreaterThan(0);
					expect(abs(step)).toBeLessThanOrEqual(15000);
				}
			}),
			{ numRuns: 100 },
		);
		expect(sizes.size).toBe(7);
	});

	it("targets seven in ten changes, half of them nerfs", () => {
		for (let careerSeed = 0; careerSeed < 50; careerSeed++) {
			const { fact } = patchOf(careerSeed);
			const [nerfs, buffs, adjustments] = [
				"dominant",
				"forgotten",
				"adjustment",
			].map((reason) => reasonsOf(fact, reason).length) as [
				number,
				number,
				number,
			];
			const share = (10 * (nerfs + buffs)) / fact.changes.length;
			expect(share).toBeGreaterThan(6.4);
			expect(share).toBeLessThan(7.6);
			expect(abs(nerfs - buffs)).toBeLessThanOrEqual(1);
			expect(adjustments).toBeGreaterThan(0);
		}
	});

	it("moves who it changes, and keeps the order of everyone else", async () => {
		await fc.assert(
			fc.property(seed, (careerSeed) => {
				const { meta, fact } = patchOf(careerSeed);
				expect(meta.patch).toBe(1);
				for (const role of ROLES) {
					const [before, after] = [zero.power[role], meta.power[role]];
					const changed = new Set(
						fact.changes
							.filter((change) => change.role === role)
							.map(({ champion }) => champion),
					);
					expect([...after.keys()]).toEqual([...before.keys()]);
					const rest = [...before]
						.filter(([id]) => !changed.has(id))
						.sort(([, a], [, b]) => b - a);
					for (const [i, [id, low]] of rest.slice(1).entries()) {
						const [above, high] = rest[i] as [string, number];
						const gap = (after.get(above) ?? 0) - (after.get(id) ?? 0);
						expect(gap > 0).toBe(high > low);
						expect(gap).toBeGreaterThanOrEqual(0);
					}
				}
			}),
			{ numRuns: 20 },
		);
	});

	it.each([
		["real", real],
		["fictional", packagedDraftContent.champions],
	])(
		"moves each champion of its fact by its step (%s)",
		async (_, champions) => {
			const seen = champions === real ? stats : NO_GAMES;
			const meta = patchZero(champions);
			await fc.assert(
				fc.property(seed, (careerSeed) => {
					const next = applyPatch(
						{ careerSeed, day: 40, meta, stats: seen },
						champions,
					);
					expect(next.fact.changes.length).toBeGreaterThanOrEqual(8);
					for (const { champion, role, step } of next.fact.changes) {
						const counts = tierCountsIn(champions, role);
						const [from, to] = [meta, next.meta].map(
							({ power }) => tierSteps(power[role], counts).get(champion) ?? 0,
						) as [number, number];
						expect(clamp(to - from, -15000, 15000)).toBe(step);
					}
				}),
				{ numRuns: 40 },
			);
		},
	);

	it("takes another champion when one has nobody left to pass", () => {
		// All in one role, and without games they all go up: often the best of
		// them only have each other to pass.
		const [template] = packagedDraftContent.champions;
		const crowd = Array.from({ length: 20 }, (_, i) => ({
			...(template as NonNullable<typeof template>),
			id: `c${i}`,
			positions: [
				{ role: "mid" as const, tier: "B" as const, power: 9000 - 100 * i },
			],
		}));
		const meta = patchZero(crowd);
		for (let careerSeed = 0; careerSeed < 50; careerSeed++) {
			const next = applyPatch(
				{ careerSeed, day: 40, meta, stats: NO_GAMES },
				crowd,
			);
			const { changes } = next.fact;
			expect(changes.length).toBeGreaterThanOrEqual(8);
			expect([...(next.meta.lastChange?.mid.keys() ?? [])].sort()).toEqual(
				changes.map(({ champion }) => champion).sort(),
			);
		}
	});

	it("still fills its size in a patch without games, only with adjustments", () => {
		const { changes } = patchOf(7, zero, NO_GAMES).fact;
		expect(changes.length).toBeGreaterThanOrEqual(8);
		for (const { reason, step } of changes) {
			expect(reason).toBe("adjustment");
			// Nobody was picked, so nobody goes down (M6).
			expect(step).toBeGreaterThan(0);
		}
	});

	it("writes a fact the career can keep", () => {
		const { fact } = patchOf(7);
		expect(fact).toMatchObject({ type: "meta.patched", patch: 1, day: 40 });
		const saved = { ...fact, position: 0 };
		expect(careerFacts.schema.parse(saved)).toEqual(saved);
		expect(encodeFact(saved)).toContain('"type":"meta.patched"');
	});

	it("draws the same patch on every machine and version", () => {
		// The fictional content: a new snapshot of the real one never moves it.
		const { champions } = packagedDraftContent;
		const meta = patchZero(champions);
		const games = played(playedPatch(meta, champions, 11, 200));
		const { fact } = applyPatch(
			{ careerSeed: 7, day: 40, meta, stats: games },
			champions,
		);
		expect(
			fact.changes.map(
				({ champion, role, step, reason }) =>
					`${champion} ${role} ${step} ${reason}`,
			),
		).toMatchInlineSnapshot(`
			[
			  "knuckleridge top -15000 dominant",
			  "brassburrow top -3334 adjustment",
			  "rootthimble jungle -15000 dominant",
			  "chalkmaw jungle 12500 forgotten",
			  "kettlesheaf jungle 9167 forgotten",
			  "seamseer mid -3750 adjustment",
			  "suncord bot -10000 dominant",
			  "rillbow bot 2500 forgotten",
			  "riftchime support 14167 adjustment",
			]
		`);
	});
});

describe("who a patch changes (M5, M6)", () => {
	it("only nerfs who dominates and never lowers who was not picked", async () => {
		const picked = new Set(
			ROLES.flatMap((role) => [...stats.picks[role].keys()]),
		);
		await fc.assert(
			fc.property(seed, (careerSeed) => {
				for (const { champion, step, reason, presence } of patchOf(careerSeed)
					.fact.changes) {
					if (presence >= 4000) expect(step).toBeLessThan(0);
					if (reason === "dominant") expect(step).toBeLessThan(0);
					if (reason === "forgotten") expect(step).toBeGreaterThan(0);
					if (!picked.has(champion)) expect(step).toBeGreaterThan(0);
				}
			}),
			{ numRuns: 100 },
		);
	});

	it("nerfs more often who dominates more", () => {
		const nerfs = new Map<string, number>();
		for (let careerSeed = 0; careerSeed < 60; careerSeed++)
			for (const { champion } of reasonsOf(
				patchOf(careerSeed).fact,
				"dominant",
			))
				nerfs.set(champion, (nerfs.get(champion) ?? 0) + 1);
		const ranked = patchCandidates(zero, stats, real)
			.dominant.map((row) => row)
			.sort((a, b) => b.excess - a.excess)
			.map(({ champion }) => nerfs.get(champion) ?? 0);
		const third = idiv(ranked.length, 3);
		const total = (counts: number[]) => counts.reduce((sum, n) => sum + n, 0);
		expect(third).toBeGreaterThan(2);
		expect(total(ranked.slice(0, third))).toBeGreaterThan(
			2 * total(ranked.slice(-third)),
		);
	});
});

describe("the draws of a patch (M8)", () => {
	it("give each size as often after any size of the patch before", () => {
		// The size is the first draw, the one that linked seeds tie (#1927).
		// It needs no games nor the real content, which take longer.
		const { champions } = packagedDraftContent;
		const meta = patchZero(champions);
		const sizes = (patch: number) =>
			Array.from(
				{ length: 126 },
				(_, careerSeed) =>
					applyPatch(
						{ careerSeed, day: 0, meta: { ...meta, patch }, stats: NO_GAMES },
						champions,
					).fact.changes.length,
			);
		const [first, second] = [sizes(0), sizes(1)];
		const samePatch = first.filter((size, i) => size === second[i]).length;
		const sameCareer = first.filter((size, i) => size === first[i + 1]).length;
		// One in seven: 18, with a deviation of 4.
		for (const same of [samePatch, sameCareer]) {
			expect(same).toBeGreaterThan(4);
			expect(same).toBeLessThan(33);
		}
	});

	it("do not tie the steps of two champions of a patch", () => {
		const pairs = Array.from({ length: 40 }, (_, careerSeed) => {
			const long = patchOf(careerSeed).fact.changes.map(
				({ step }) => abs(step) > 10000,
			);
			return long.slice(1).map((step, i) => [long[i], step]);
		}).flat();
		const same = pairs.filter(([a, b]) => a === b).length;
		// Half of them, with a deviation of 3 % of the pairs.
		expect(pairs.length).toBeGreaterThan(300);
		expect((100 * same) / pairs.length).toBeGreaterThan(38);
		expect((100 * same) / pairs.length).toBeLessThan(65);
	});
});

describe("the readings after a patch (M21)", () => {
	const team = {
		careerSeed: 7,
		team: "T1",
		style: NEUTRAL_STYLE,
		analysis: 50,
		practice: 0,
	};
	const errors = (current: MetaState, previous?: MetaState) => {
		const { champions } = metaReading(team, { current, previous }, real);
		return new Map(
			ROLES.flatMap((role) =>
				[...champions[role]].map(
					([id, { error }]) => [`${role} ${id}`, error] as const,
				),
			),
		);
	};
	const redrawn = (before: Map<string, number>, after: Map<string, number>) =>
		[...after]
			.filter(([key, error]) => error !== before.get(key))
			.map(([key]) => key)
			.sort();
	const changed = ({ changes }: Patch["fact"]) =>
		changes.map(({ role, champion }) => `${role} ${champion}`).sort();

	it("draw a new error for the champions it changes, and only for them", () => {
		const one = patchOf(7);
		const two = patchOf(7, one.meta);
		const [first, second, third] = [
			errors(zero),
			errors(one.meta, zero),
			errors(two.meta, one.meta),
		];
		expect(redrawn(first, second)).toEqual(changed(one.fact));
		// Those of the first patch keep theirs through the second one.
		expect(redrawn(second, third)).toEqual(changed(two.fact));
	});

	it("know the last patch that changed each champion", () => {
		const one = patchOf(7);
		const two = patchOf(7, one.meta);
		const last = (patch: Patch) =>
			ROLES.flatMap((role) =>
				[...(patch.meta.lastChange?.[role] ?? [])].map(
					([id, at]) => [`${role} ${id}`, at] as const,
				),
			);
		const expected = new Map([
			...changed(one.fact).map((key) => [key, 1] as const),
			...changed(two.fact).map((key) => [key, 2] as const),
		]);
		expect(new Map(last(two))).toEqual(expected);
		expect(one.meta.lastChange).not.toBe(two.meta.lastChange);
	});
});
