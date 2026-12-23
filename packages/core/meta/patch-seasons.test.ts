import { type AiContent, ROLES } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { loadRealContent, packagedDraftContent } from "../content";
import { abs, idiv } from "../math/int";
import type { Emitted } from "../server/dispatcher";
import { applyPatch } from "./patch";
import { playedPatch } from "./patch.fixtures";
import { countGames, NO_GAMES, type PatchStats } from "./patch-stats";
import {
	byRole,
	type MetaState,
	metaTiers,
	patchZero,
	tierCountsIn,
} from "./power";
import { tierSteps } from "./tier-steps";

// Plan 18, M3: patch after patch, on games drawn from the tiers of each one.

const real = loadRealContent().draft.champions;
const fictional = packagedDraftContent.champions;
const zero = patchZero(real);
const played = (facts: readonly Emitted[]) => countGames(NO_GAMES, facts);

/** 100 games as the tiers of a patch would give them, without playing them. */
const PICKS = { "S+": 45, S: 30, A: 15, B: 5, C: 1, D: 0 } as const;
const typicalGames = (
	meta: MetaState,
	champions: AiContent["champions"],
): PatchStats => {
	const tiers = metaTiers(meta, champions);
	return {
		...NO_GAMES,
		games: 100,
		picks: byRole(
			(role) =>
				new Map(
					[...tiers[role]].map(([id, tier]) => [
						id,
						{ picks: PICKS[tier], wins: idiv(PICKS[tier], 2) },
					]),
				),
		),
	};
};

describe("patch after patch", () => {
	it.each([1, 2, 3])("keep the scale of each role (career %i)", (seed) => {
		// Without it, nerf after nerf the powers close up, and an id decides
		// who is in S+.
		const top = (meta: MetaState) =>
			ROLES.map((role) =>
				[...meta.power[role].values()].sort((a, b) => b - a).slice(0, 10),
			);
		const start = top(zero);
		const cuts = ROLES.map((role) => tierCountsIn(real, role)[0]?.[1] ?? 0);
		const steps = (meta: MetaState) =>
			byRole((role) => tierSteps(meta.power[role], tierCountsIn(real, role)));
		const misses: number[] = [];
		let meta = zero;
		let before = steps(meta);
		for (let patch = 0; patch < 110; patch++) {
			const stats = typicalGames(meta, real);
			const next = applyPatch({ careerSeed: seed, day: 0, meta, stats }, real);
			const after = steps(next.meta);
			for (const { champion, role, step } of next.fact.changes) {
				const from = before[role].get(champion) ?? 0;
				const to = after[role].get(champion) ?? 0;
				if (from >= 40000 && step < 0) misses.push(abs(to - from - step));
			}
			({ meta } = next);
			before = after;
			const powers = top(meta);
			expect(powers).toEqual(start);
			const tied = powers.filter((role, i) => {
				const slots = cuts[i] ?? 0;
				return role[slots - 1] === role[slots];
			});
			expect(tied).toEqual([]);
		}
		// Only what the other changes of the role add is left.
		misses.sort((a, b) => a - b);
		expect(misses.length).toBeGreaterThan(200);
		expect(misses[idiv(misses.length, 2)]).toBeLessThan(1000);
	});

	it.each([
		["real", real],
		["fictional", fictional],
	])("keep the slots of each tier of the %s content (M3)", (_, champions) => {
		let meta = patchZero(champions);
		for (let patch = 0; patch < 20; patch++) {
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
		expect(meta.patch).toBe(20);
	});

	it("renew who is in S+", () => {
		const best = (meta: MetaState) =>
			ROLES.flatMap((role) =>
				[...metaTiers(meta, real)[role]]
					.filter(([, tier]) => tier === "S+")
					.map(([id]) => `${role} ${id}`),
			);
		const start = best(zero);
		const seen = new Set(start);
		let meta = zero;
		for (let patch = 0; patch < 10; patch++) {
			const games = playedPatch(meta, real, patch, 150);
			meta = applyPatch(
				{ careerSeed: 1, day: 0, meta, stats: played(games) },
				real,
			).meta;
			for (const id of best(meta)) seen.add(id);
		}
		// Ten patches, two seasons, take at least as many new ones there.
		expect(seen.size).toBeGreaterThanOrEqual(2 * start.length);
	});
});
