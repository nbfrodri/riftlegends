import { expect, test } from "vitest";
import { realSeason, replayDigest } from "./season-replay.fixtures";

// Speed work on the season (#584) must not change a single fact: the log of a
// fixed seed hashes the same before and after (it changes with SIM_VERSION, 23 since #374).
// #583 changed it once: the real formats now carry stage names and the format
// travels in `season.create`. Without those names the digest is the one of main
// (f85b2437...), so no simulated fact changed.
// #622 changed it once more, with data only: the champions gained
// `ultCooldownTenths`, which moves the content version carried by
// `season.create`. Hashing with the version computed without that field (and its source marks) gives
// 5946c1b7... again, so no simulated fact changed.
// #627 changed it once more: MSI and Worlds declare their real draws (and MSI
// reorders its direct places), and `season.create` carries those formats. With
// the MSI and Worlds formats of main the digest is ecac326e... again, so no
// fact of these days changed; SIM_VERSION 19 is for the drawn brackets.
// #339 changed it on purpose (SIM_VERSION 20): ultimates count and are spent in
// contests, events carry `spent` and `onCooldown`, and the rules gained
// `ultHaste` and `cooldowns`, with `blueSide`, the tower gold and the top's assist weight recalibrated.
// #631 changed it again: First Stand draws its groups by pots, and
// `season.create` carries that format. With the First Stand format of main the
// digest is 0d186ab1... again, so no simulated fact of these days changed;
// SIM_VERSION 21 is for the drawn groups.
// #364 changed it on purpose (SIM_VERSION 22): the draft AI plans around its
// pick order and its weights were recalibrated, so the AI's picks and the
// games after them change. With the AI files of main the digest is
// 293639af... again, so nothing else changed.
// #374 changed it on purpose (SIM_VERSION 23): summoner spells count and are
// spent in contests, events and snapshots carry them, the rules gained
// `summoners` and `cooldowns.spells`, and the content gained the spell
// cooldowns and each real champion's usual pair.
// #427 changed it with data only: MSI seeds its play-in by the First Stand
// ranking, Worlds fills its Swiss pots as the real 2026 pools and ranks the
// Swiss by series lost too, and `season.create` carries those formats. With
// the MSI and Worlds formats of main the digest is 2ce0ce55... again, so no
// fact of these days changed.
// #734 changed it with data only: the LCP Swiss ranks by series lost too, and
// `season.create` carries that format. With the LCP format of #427 the digest
// is 5479f503... again, so no fact of these days changed.
// #648 (SIM_VERSION 24) only adds `competition.drawn` to the First Stand
// groups, which start after these days, so the digest does not change.
// #760 (SIM_VERSION 25) only adds stage pressure to playoffs, finals and
// international series; these days are all regular, so the digest stays.
// #767 changed it on purpose (SIM_VERSION 26): composure counts per player
// and at 60 % instead of the team average at 20 %. These regular Bo3s have
// decisive games 2 and 3, where it counts, so the facts change from the first
// of them. With the team-level mental.ts of #760 the digest is 02e3b36d...
// again, so nothing else changed.

test("the first match days of the real season keep their fact log", () => {
	expect(replayDigest(realSeason(9), 3)).toEqual({
		played: 3,
		digest: "b13fdf1c5973e2b4ae99b00e487473dee50f9c9a0662f95333915d6d8360d1ab",
	});
}, 120_000);

test("playing the days in batches of series keeps the same fact log", () => {
	expect(replayDigest(realSeason(9), 3, undefined, { size: 2 })).toEqual({
		played: 3,
		digest: "b13fdf1c5973e2b4ae99b00e487473dee50f9c9a0662f95333915d6d8360d1ab",
	});
}, 120_000);
