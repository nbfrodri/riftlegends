import { careerFacts, encodeFact, ROLES } from "@rift-legends/contracts";
import fc from "fast-check";
import { beforeAll, describe, expect, it } from "vitest";
import { loadRealContent, packagedDraftContent } from "../content";
import { abs } from "../math/int";
import type { Emitted } from "../server/dispatcher";
import { applyPatch, type Patch } from "./patch";
import { playedPatch } from "./patch.fixtures";
import { countGames, NO_GAMES } from "./patch-stats";
import { type MetaState, metaTiers, patchZero, tierCountsIn } from "./power";
import { metaReading } from "./reading";
import { NEUTRAL_STYLE } from "./region-style";

// Plan 18, M3 to M8: the patches of a career.

const real = loadRealContent().draft.champions;
const fictional = packagedDraftContent.champions;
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

	it("changes from 8 to 14 champions, once each and within its size", () => {
		const sizes = new Set<number>();
		fc.assert(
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
			{ numRuns: 200 },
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

	it("moves the power of who it changes, and of nobody else", () => {
		fc.assert(
			fc.property(seed, (careerSeed) => {
				const { meta, fact } = patchOf(careerSeed);
				expect(meta.patch).toBe(1);
				for (const role of ROLES) {
					const steps = new Map(
						fact.changes
							.filter((change) => change.role === role)
							.map(({ champion, step }) => [champion, step]),
					);
					expect([...meta.power[role].keys()]).toEqual([
						...zero.power[role].keys(),
					]);
					for (const [id, power] of meta.power[role]) {
						const moved = power - (zero.power[role].get(id) ?? 0);
						const step = steps.get(id) ?? 0;
						expect(moved > 0).toBe(step > 0);
						expect(moved < 0).toBe(step < 0);
						expect(power).toBeGreaterThanOrEqual(0);
						expect(power).toBeLessThanOrEqual(10000);
						expect(Number.isInteger(power)).toBe(true);
					}
				}
			}),
			{ numRuns: 50 },
		);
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
		expect(
			patchOf(7).fact.changes.map(
				({ champion, role, step, reason }) =>
					`${champion} ${role} ${step} ${reason}`,
			),
		).toMatchInlineSnapshot();
	});
});

describe("who a patch changes (M5, M6)", () => {
	it("only nerfs who dominates and never lowers who was not picked", () => {
		const picked = new Set(
			ROLES.flatMap((role) => [...stats.picks[role].keys()]),
		);
		fc.assert(
			fc.property(seed, (careerSeed) => {
				for (const { champion, step, reason, presence } of patchOf(careerSeed)
					.fact.changes) {
					if (presence >= 4000) expect(step).toBeLessThan(0);
					if (reason === "dominant") expect(step).toBeLessThan(0);
					if (reason === "forgotten") expect(step).toBeGreaterThan(0);
					if (!picked.has(champion)) expect(step).toBeGreaterThan(0);
				}
			}),
			{ numRuns: 200 },
		);
	});

	it("nerfs more often who dominates more", () => {
		const nerfs = new Map<string, number>();
		for (let careerSeed = 0; careerSeed < 400; careerSeed++)
			for (const { champion } of reasonsOf(
				patchOf(careerSeed).fact,
				"dominant",
			))
				nerfs.set(champion, (nerfs.get(champion) ?? 0) + 1);
		const byPresence = [...nerfs.keys()].sort(
			(a, b) => presenceOf(b) - presenceOf(a),
		);
		const half = byPresence.length >> 1;
		const total = (ids: string[]) =>
			ids.reduce((sum, id) => sum + (nerfs.get(id) ?? 0), 0);
		expect(total(byPresence.slice(0, half))).toBeGreaterThan(
			1.5 * total(byPresence.slice(-half)),
		);
	});

	const presenceOf = (champion: string) =>
		ROLES.reduce(
			(sum, role) => sum + (stats.picks[role].get(champion)?.picks ?? 0),
			stats.bans.get(champion) ?? 0,
		);
});

describe("the draws of a patch (M8)", () => {
	it("are not tied to those of the patch before or of the next career", () => {
		// Tied streams would repeat a handful of offsets between two patches.
		const offsets = (other: (careerSeed: number) => Patch) => {
			const seen = new Set<number>();
			for (let careerSeed = 0; careerSeed < 300; careerSeed++) {
				const [a, b] = [patchOf(careerSeed), other(careerSeed)].map(
					({ fact }) => fact.changes[0]?.step ?? 0,
				) as [number, number];
				seen.add(abs(a) - abs(b));
			}
			return seen.size;
		};
		expect(offsets((s) => patchOf(s, { ...zero, patch: 1 }))).toBeGreaterThan(
			250,
		);
		expect(offsets((s) => patchOf(s + 1))).toBeGreaterThan(250);
	});

	it("give each size as often after any size of the patch before", () => {
		// The size is the first draw, the one a badly keyed seed ties (#1927).
		const same = Array.from({ length: 700 }, (_, careerSeed) => {
			const next = patchOf(careerSeed, { ...zero, patch: 1 }).fact;
			return patchOf(careerSeed).fact.changes.length === next.changes.length;
		}).filter(Boolean).length;
		// One in seven: 100, with a deviation of 9.3.
		expect(same).toBeGreaterThan(60);
		expect(same).toBeLessThan(140);
	});

	it("do not tie the steps of two champions of a patch", () => {
		const pairs = Array.from({ length: 400 }, (_, careerSeed) =>
			patchOf(careerSeed).fact.changes.slice(0, 2),
		).map((pair) => pair.map(({ step }) => (abs(step) > 10000 ? 1 : 0)));
		const same = pairs.filter(([a, b]) => a === b).length;
		// Half of them: 200, with a deviation of 10.
		expect(same).toBeGreaterThan(150);
		expect(same).toBeLessThan(250);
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

describe("ten seasons of patches", () => {
	it.each([
		["real", real],
		["fictional", fictional],
	])("keep the slots of each tier of the %s content (M3)", (_, champions) => {
		let meta = patchZero(champions);
		for (let patch = 0; patch < 50; patch++) {
			const seen = played(playedPatch(meta, champions, patch, 60));
			meta = applyPatch(
				{ careerSeed: 3, day: 0, meta, stats: seen },
				champions,
			).meta;
			const tiers = metaTiers(meta, champions);
			for (const role of ROLES)
				for (const [tier, count] of tierCountsIn(champions, role))
					expect(
						[...tiers[role].values()].filter((t) => t === tier),
					).toHaveLength(count);
		}
		expect(meta.patch).toBe(50);
	});

	it("leave nobody in S+ for more than four patches in a row", () => {
		const longest: number[] = [];
		for (let careerSeed = 0; careerSeed < 6; careerSeed++) {
			let meta = zero;
			let longestHere = 0;
			const streaks = new Map<string, number>();
			for (let patch = 1; patch <= 50; patch++) {
				const seen = played(
					playedPatch(meta, real, 100 * careerSeed + patch, 450),
				);
				meta = applyPatch({ careerSeed, day: 0, meta, stats: seen }, real).meta;
				for (const role of ROLES)
					for (const [id, tier] of metaTiers(meta, real)[role]) {
						const key = `${role} ${id}`;
						const streak = tier === "S+" ? (streaks.get(key) ?? 0) + 1 : 0;
						streaks.set(key, streak);
						if (streak > longestHere) longestHere = streak;
					}
			}
			longest.push(longestHere);
		}
		for (const streak of longest) expect(streak).toBeLessThanOrEqual(4);
	});
});
