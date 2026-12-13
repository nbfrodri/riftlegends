import type { Item, Role } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import champions from "../content/real/champions/champions.json";
import published from "../content/real/item-builds.json";
import { type BuildChampion, buildsAgainst, type Lineup } from "./items";

// The main item the simulation gives each real champion, checked against what
// the pros buy with it in each role (`item-builds.json`, plan 46; #1533).

const byId = new Map(
	(champions as unknown as (BuildChampion & { id: string })[]).map(
		(champion) => [champion.id, champion],
	),
);
const categories = new Map(
	published.items.map(({ id, categories }) => [id, categories]),
);
const nobody: Lineup = {
	top: undefined,
	jungle: undefined,
	mid: undefined,
	bot: undefined,
	support: undefined,
};

/** The first item of a champion's build in a role, against no rival. */
function mainItemOf(id: string, role: Role): Item {
	const champion = byId.get(id);
	if (!champion) throw new Error(`No real champion ${id}`);
	const [main] = buildsAgainst({ ...nobody, [role]: champion }, nobody)[role];
	return main as Item;
}

const MAIN_ITEMS: readonly Item[] = [
	"crit",
	"fighter",
	"mage",
	"tank",
	"utility",
];

/**
 * Upgrades of the support's starting item: every support buys one, whatever
 * the champion, so they say nothing about the champion's build.
 */
const SUPPORT_ITEM = new Set([3869, 3870, 3871, 3876, 3877]);

/**
 * The main category the pros buy most: each item of the list, ordered by
 * times bought, weighs more the earlier it comes; a tie goes to the category
 * of the earliest item.
 */
function proMainItem(items: readonly number[]): Item {
	const list = items.filter((id) => !SUPPORT_ITEM.has(id));
	const score = new Map(MAIN_ITEMS.map((item) => [item, 0]));
	list.forEach((id, index) => {
		for (const category of categories.get(id) ?? []) {
			const now = score.get(category as Item);
			if (now !== undefined)
				score.set(category as Item, now + list.length - index);
		}
	});
	const best = [...score.values()].reduce((a, b) => (b > a ? b : a), 0);
	for (const id of list)
		for (const category of categories.get(id) ?? [])
			if (score.get(category as Item) === best) return category as Item;
	throw new Error("A build without a main item");
}

describe("engage champions buy what their damage asks for (#1533)", () => {
	it("gives a magic engage the mage build: Orianna and Lissandra mid", () => {
		expect(mainItemOf("Orianna", "mid")).toBe("mage");
		expect(mainItemOf("Lissandra", "mid")).toBe("mage");
	});

	it("keeps the tank build for a magic engage with a tank's frontline: Thresh", () => {
		expect(mainItemOf("Thresh", "support")).toBe("tank");
	});

	it("gives a magic engage in support the utility build: Nami and Seraphine", () => {
		expect(mainItemOf("Nami", "support")).toBe("utility");
		expect(mainItemOf("Seraphine", "support")).toBe("utility");
		expect(mainItemOf("Seraphine", "bot")).toBe("mage");
	});

	it("gives a physical engage the fighter build: Vi jungle", () => {
		expect(mainItemOf("Vi", "jungle")).toBe("fighter");
	});
});

describe("the main item against the pro builds (#1533)", () => {
	it("leaves out only the support's starting item upgrades", () => {
		for (const id of SUPPORT_ITEM)
			expect(categories.get(id), String(id)).toEqual(["utility"]);
	});

	it("matches the category the pros buy most, but for the listed champions", () => {
		const differ: Record<string, Item> = {};
		for (const { champion, role, items } of published.builds) {
			const pro = proMainItem(items);
			if (byId.has(champion) && mainItemOf(champion, role as Role) !== pro)
				differ[`${champion} ${role}`] = pro;
		}
		expect(differ).toEqual({
			// An engage support the pros build as a mage.
			"Neeko support": "mage",
			// Outside #1533: the rule of the other kinds, as it stands.
			// Tanks that the pros build with damage or support items.
			"Galio mid": "mage",
			"Galio top": "mage",
			"Gragas top": "mage",
			"Maokai jungle": "mage",
			"JarvanIV jungle": "fighter",
			"Blitzcrank support": "utility",
			// Mages and enchanters in support.
			"Karma support": "utility",
			"Lux support": "utility",
			"Bard support": "tank",
			"Rakan support": "tank",
			// Marksmen with on-hit, lethality or magic items, not critical strike.
			"Ezreal bot": "fighter",
			"Kalista bot": "fighter",
			"KogMaw bot": "fighter",
			"Varus bot": "fighter",
			"Kaisa bot": "mage",
			"Varus top": "mage",
			// An enchanter played as a marksman.
			"Senna bot": "crit",
			// Assassins whose items differ from their damage split.
			"TwistedFate mid": "mage",
			"TwistedFate top": "crit",
			"Shyvana jungle": "fighter",
			"Trundle jungle": "tank",
		});
	});
});
