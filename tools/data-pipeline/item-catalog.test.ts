import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
	type CatalogItem,
	categoriesOf,
	isFinished,
	itemResolver,
	readItems,
} from "./item-catalog.ts";
import { ITEM_MANUAL } from "./item-manual.ts";

const source: unknown = JSON.parse(
	readFileSync(
		new URL("./fixtures/communitydragon/items.json", import.meta.url),
		"utf8",
	),
);
const items = readItems(source);
const resolve = itemResolver(items);
const byName = (name: string) => {
	const id = resolve(name);
	const item = items.find((entry) => entry.id === id);
	if (!item) throw new Error(`No item ${name}`);
	return item;
};

describe("readItems", () => {
	test("keeps what classifies an item and no icon or description", () => {
		const text = JSON.stringify(items);
		expect(text).not.toContain("iconPath");
		expect(text).not.toContain("mainText");
		expect(byName("Thornmail")).toMatchObject({ id: 3075, wounds: true });
		expect(byName("Infinity Edge").wounds).toBe(false);
	});
	test("reads back its own cached shape", () => {
		expect(readItems({ items })).toEqual(items);
	});
	test("rejects a body that is not an item list", () => {
		expect(() => readItems({})).toThrow();
		expect(() => readItems([])).toThrow();
		expect(() => readItems([{ id: "x", name: "Boots" }])).toThrow();
	});
});

describe("itemResolver", () => {
	test("resolves a name to the Rift id, not the ARAM or Arena duplicate", () => {
		expect(resolve("Infinity Edge")).toBe(3031);
		expect(resolve("Thornmail")).toBe(3075);
		expect(resolve("Mercury's Treads")).toBe(3111);
	});
	test("ignores case and the kind of apostrophe", () => {
		expect(resolve("mercury’s treads")).toBe(3111);
		expect(resolve("ZHONYA'S HOURGLASS")).toBe(3157);
	});
	test("takes the item in the shop when another id shares its name", () => {
		// 2056 is out of the shop: the trinket 3340 is the one players carry.
		expect(resolve("Stealth Ward")).toBe(3340);
	});
	test("falls back to a Rift item out of the shop, such as a transformed one", () => {
		expect(resolve("Muramana")).toBe(3042);
	});
	test("never invents an id", () => {
		expect(resolve("Warden's Mail")).toBeUndefined();
		expect(resolve("")).toBeUndefined();
	});
});

describe("isFinished", () => {
	test.each([
		["Infinity Edge", true],
		["Thornmail", true],
		// Boots from the second tier up, and finished support items.
		["Mercury's Treads", true],
		["Chainlaced Crushers", true],
		["Bloodsong", true],
		["Boots", false],
		["Bramble Vest", false],
		["World Atlas", false],
		["Doran's Blade", false],
		["Scorchclaw Pup", false],
		["Control Ward", false],
		["Health Potion", false],
		["Stealth Ward", false],
	])("%s: %s", (name, finished) => {
		expect(isFinished(byName(name))).toBe(finished);
	});
});

describe("categoriesOf", () => {
	test.each([
		["Infinity Edge", ["crit"]],
		["Mortal Reminder", ["crit", "antiHeal"]],
		["Thornmail", ["tank", "armor", "antiHeal"]],
		["Zhonya's Hourglass", ["mage", "armor"]],
		["Guardian Angel", ["fighter", "armor"]],
		["Sundered Sky", ["fighter"]],
		["Rabadon's Deathcap", ["mage"]],
		["Kaenic Rookern", ["tank", "magicResist"]],
		["Locket of the Iron Solari", ["tank", "utility", "armor", "magicResist"]],
		["Moonstone Renewer", ["mage", "utility"]],
		["Mikael's Blessing", ["utility"]],
		["Bloodsong", ["utility"]],
		// Gold alone is not support: only the support items' gold counts.
		["Stormsurge", ["mage"]],
		// Boots are only boots, so a player never shows two pairs.
		["Mercury's Treads", ["boots"]],
		["Plated Steelcaps", ["boots"]],
	])("%s: %j", (name, categories) => {
		expect(categoriesOf(byName(name))).toEqual(categories);
	});
	test("the manual list decides what the rule cannot", () => {
		expect(categoriesOf(byName("Gunmetal Greaves"))).toEqual(["boots"]);
		expect(categoriesOf(byName("Heartsteel"))).toEqual(["tank"]);
		expect(categoriesOf(byName("Fimbulwinter"))).toEqual(["tank"]);
	});
	test("every manual entry cites its source", () => {
		for (const entry of Object.values(ITEM_MANUAL))
			expect(entry.source).toMatch(/^https:\/\//);
	});
	test("an item without any category gets none", () => {
		const bare: CatalogItem = {
			id: 1,
			name: "x",
			inStore: true,
			from: [],
			to: [],
			categories: ["AttackSpeed"],
			wounds: false,
		};
		expect(categoriesOf(bare)).toEqual([]);
	});
});
