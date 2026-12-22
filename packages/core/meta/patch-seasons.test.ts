import { ROLES } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { loadRealContent, packagedDraftContent } from "../content";
import type { Emitted } from "../server/dispatcher";
import { applyPatch } from "./patch";
import { playedPatch } from "./patch.fixtures";
import { countGames, NO_GAMES } from "./patch-stats";
import { type MetaState, metaTiers, patchZero, tierCountsIn } from "./power";

// Plan 18, M3: patch after patch, on games drawn from the tiers of each one.

const real = loadRealContent().draft.champions;
const fictional = packagedDraftContent.champions;
const zero = patchZero(real);
const played = (facts: readonly Emitted[]) => countGames(NO_GAMES, facts);

describe("patch after patch", () => {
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
