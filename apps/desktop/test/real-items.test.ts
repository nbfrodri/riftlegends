import { type Item, ROLES } from "@rift-legends/contracts";
import { ITEM_CATEGORIES } from "@rift-legends/contracts/real-item-builds";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
	type ItemBuilds,
	realItemBuilds,
	realItemsFor,
} from "../src/renderer/match/real-items";

// Plan 46 §3.2 (#1528): each slot of the simulation's build is drawn as a
// real item of its category, from the champion's list, then its kind's, then
// its role's; never twice on one player, and never saved.

const builds: ItemBuilds = {
	items: [
		{ id: 1, categories: ["fighter"] },
		{ id: 2, categories: ["fighter", "armor"] },
		{ id: 3, categories: ["boots"] },
		{ id: 4, categories: ["fighter"] },
		{ id: 5, categories: ["fighter"] },
		{ id: 6, categories: ["armor"] },
		{ id: 7, categories: ["fighter", "antiHeal"] },
		{ id: 8, categories: ["boots"] },
		{ id: 9, categories: ["mage"] },
	],
	champions: [
		{ champion: "Aatrox", kind: "assassin" },
		{ champion: "Garen", kind: "assassin" },
	],
	builds: [{ champion: "Aatrox", role: "top", games: 20, items: [2, 1, 3] }],
	kinds: [{ kind: "assassin", role: "top", items: [4, 1, 8] }],
	roles: [{ role: "top", items: [5, 7, 6, 9] }],
};

describe("realItemsFor", () => {
	it("takes the champion's list first, then its kind's, then its role's", () => {
		expect(
			realItemsFor(
				["fighter", "boots", "fighter", "fighter", "fighter", "fighter"],
				"Aatrox",
				"top",
				builds,
			),
		).toEqual([2, 3, 1, 4, 5, 7]);
	});

	it("gives each slot an item of its category and never repeats one", () => {
		// 2 is both fighter and armor: once spent on a fighter slot, the armor
		// slot takes the next armor item.
		expect(
			realItemsFor(["fighter", "armor", "antiHeal"], "Aatrox", "top", builds),
		).toEqual([2, 6, 7]);
	});

	it("leaves only the slot without a candidate generic", () => {
		expect(
			realItemsFor(["crit", "fighter", "magicResist"], "Aatrox", "top", builds),
		).toEqual([null, 2, null]);
	});

	it("falls back to the kind's and the role's lists for a champion without build", () => {
		expect(realItemsFor(["boots", "fighter"], "Garen", "top", builds)).toEqual([
			8, 4,
		]);
	});

	it("draws a champion outside the real catalog, as in fictional content, all generic", () => {
		expect(
			realItemsFor(["fighter", "boots"], "forge-knight", "top", builds),
		).toEqual([null, null]);
		expect(realItemsFor([], "Aatrox", "top", builds)).toEqual([]);
	});

	const anyBuild = fc.array(fc.constantFrom(...ITEM_CATEGORIES), {
		maxLength: 6,
	});
	const anyChampion = fc.constantFrom(
		...realItemBuilds.champions.map(({ champion }) => champion),
		"forge-knight",
	);
	const anyRole = fc.constantFrom(...ROLES);

	it("keeps the slots already drawn when the next item is bought, with the published builds", async () => {
		await fc.assert(
			fc.property(anyBuild, anyChampion, anyRole, (build, champion, role) => {
				const all = realItemsFor(build, champion, role, realItemBuilds);
				for (let n = 0; n <= build.length; n++)
					expect(
						realItemsFor(build.slice(0, n), champion, role, realItemBuilds),
					).toEqual(all.slice(0, n));
			}),
		);
	});

	it("is deterministic, respects each category and never repeats an item, with the published builds", async () => {
		const categories = new Map<number, readonly Item[]>(
			realItemBuilds.items.map(({ id, categories }) => [id, categories]),
		);
		await fc.assert(
			fc.property(anyBuild, anyChampion, anyRole, (build, champion, role) => {
				const drawn = realItemsFor(build, champion, role, realItemBuilds);
				expect(realItemsFor(build, champion, role, realItemBuilds)).toEqual(
					drawn,
				);
				expect(drawn).toHaveLength(build.length);
				drawn.forEach((id, slot) => {
					const category = build[slot];
					if (id !== null && category)
						expect(categories.get(id)).toContain(category);
				});
				const real = drawn.filter((id) => id !== null);
				expect(new Set(real).size).toBe(real.length);
			}),
		);
	});

	it("gives a real champion of the published builds real items in every common slot", () => {
		expect(
			realItemsFor(
				["fighter", "boots", "fighter", "fighter"],
				"Aatrox",
				"jungle",
				realItemBuilds,
			).every((id) => id !== null),
		).toBe(true);
	});
});
