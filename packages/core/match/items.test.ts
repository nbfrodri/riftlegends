import { type Item, ROLES, type Role } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { packagedMatchContent } from "../content";
import {
	type BuildChampion,
	buildsAgainst,
	hasteOf,
	type Lineup,
	ownedItems,
} from "./items";

const catalog = packagedMatchContent.rules.items;

const champion = (
	damage: BuildChampion["damage"],
	archetypes: BuildChampion["archetypes"],
	split: [number, number, number],
	kit: BuildChampion["kit"] = [],
	frontline = 3,
): BuildChampion => ({ damage, archetypes, split, kit, frontline });

// Example champions of each kind, as the real content describes them.
const marksman = champion("physical", ["carry"], [100, 0, 0]);
const fighter = champion("physical", ["skirmish", "dive"], [100, 0, 0]);
const mage = champion("magic", ["poke"], [0, 100, 0]);
const magicCarry = champion("magic", ["hypercarry"], [20, 80, 0]);
const tank = champion("magic", ["tank", "engage"], [30, 70, 0]);
/** A magic engage with a tank's frontline, like Thresh. */
const engage = champion("magic", ["engage", "peel"], [0, 100, 0], [], 6);
const physicalEngage = champion("physical", ["engage", "dive"], [90, 10, 0]);
const enchanter = champion("utility", ["utility"], [0, 100, 0], ["enchanter"]);

const lineup = (
	top: BuildChampion | undefined,
	jungle: BuildChampion | undefined,
	mid: BuildChampion | undefined,
	bot: BuildChampion | undefined,
	support: BuildChampion | undefined,
): Lineup => ({ top, jungle, mid, bot, support });

/** A team half physical, half magic, without enchanter: it asks for no answer. */
const neutral = lineup(fighter, fighter, mage, mage, tank);
const standard = lineup(fighter, tank, mage, marksman, engage);

const twice = (core: Item): Item[] => [core, "boots", core, core, core, core];

describe("O1 · the build of each kind of champion (#338)", () => {
	it("buys the main item of its kind first, boots second and the main item after", () => {
		const builds = buildsAgainst(standard, neutral);
		expect(builds.top).toEqual(twice("fighter"));
		expect(builds.jungle).toEqual(twice("tank"));
		expect(builds.mid).toEqual(twice("mage"));
		expect(builds.bot).toEqual(twice("crit"));
		expect(builds.support).toEqual(twice("tank"));
	});

	it("gives a magic carry mage items and an enchanter utility", () => {
		const builds = buildsAgainst(
			lineup(fighter, fighter, magicCarry, marksman, enchanter),
			neutral,
		);
		expect(builds.mid).toEqual(twice("mage"));
		expect(builds.support).toEqual(twice("utility"));
	});

	it("gives an engage the item of its damage, or tank if a magic one has a tank's frontline (#1533)", () => {
		const magicEngage = (frontline: number) =>
			champion("magic", ["engage", "pick"], [20, 80, 0], [], frontline);
		const builds = buildsAgainst(
			lineup(
				champion("physical", ["engage", "dive"], [90, 10, 0], [], 7),
				magicEngage(5),
				magicEngage(2),
				marksman,
				magicEngage(6),
			),
			neutral,
		);
		expect(builds.top).toEqual(twice("fighter"));
		expect(builds.jungle).toEqual(twice("mage"));
		expect(builds.mid).toEqual(twice("mage"));
		expect(builds.support).toEqual(twice("tank"));
	});

	it("gives a magic engage in support the utility build (#1533)", () => {
		const magicEngage = champion("magic", ["engage", "peel"], [0, 100, 0]);
		const builds = buildsAgainst(
			lineup(fighter, fighter, magicEngage, marksman, magicEngage),
			neutral,
		);
		expect(builds.mid).toEqual(twice("mage"));
		expect(builds.support).toEqual(twice("utility"));
	});

	it("gives a champion without data the usual item of its role", () => {
		const builds = buildsAgainst(
			lineup(undefined, undefined, undefined, undefined, undefined),
			neutral,
		);
		expect(builds).toEqual({
			top: twice("fighter"),
			jungle: twice("fighter"),
			mid: twice("mage"),
			bot: twice("crit"),
			support: twice("utility"),
		});
	});
});

describe("O2 · the rival changes the build (#338)", () => {
	const physical = lineup(fighter, fighter, fighter, marksman, physicalEngage);
	const magic = lineup(mage, tank, mage, magicCarry, mage);

	it("buys armor against a physical team: last, or third for a tank", () => {
		const builds = buildsAgainst(standard, physical);
		expect(builds.mid).toEqual([
			"mage",
			"boots",
			"mage",
			"mage",
			"mage",
			"armor",
		]);
		expect(builds.jungle).toEqual([
			"tank",
			"boots",
			"armor",
			"tank",
			"tank",
			"tank",
		]);
	});

	it("buys magic resist against a magic team", () => {
		const builds = buildsAgainst(standard, magic);
		expect(builds.bot.at(-1)).toBe("magicResist");
		expect(builds.support[2]).toBe("magicResist");
	});

	it("asks for 60 % of the rival's damage of one type, not 59 %", () => {
		// Mean physical share: (100 + 100 + 0 + 0 + 100 + ... ) / 5.
		const at60 = lineup(
			fighter,
			fighter,
			mage,
			champion("physical", ["carry"], [100, 0, 0]),
			champion("mixed", ["tank"], [0, 100, 0]),
		);
		expect(buildsAgainst(standard, at60).bot.at(-1)).toBe("armor");
		const at59 = lineup(
			fighter,
			fighter,
			mage,
			champion("physical", ["carry"], [95, 5, 0]),
			champion("mixed", ["tank"], [0, 100, 0]),
		);
		expect(buildsAgainst(standard, at59).bot.at(-1)).toBe("crit");
	});

	it("buys one anti-heal against an enchanter: the first damage dealer, fourth", () => {
		const healing = lineup(fighter, tank, mage, marksman, enchanter);
		const builds = buildsAgainst(standard, healing);
		expect(builds.top).toEqual([
			"fighter",
			"boots",
			"fighter",
			"antiHeal",
			"fighter",
			"fighter",
		]);
		const buyers = ROLES.filter((role: Role) =>
			builds[role].includes("antiHeal"),
		);
		expect(buyers).toEqual(["top"]);
		const tanksUp = buildsAgainst(
			lineup(tank, tank, mage, marksman, tank),
			healing,
		);
		expect(tanksUp.mid[3]).toBe("antiHeal");
	});

	it("buys neither against a balanced team without enchanter", () => {
		const builds = buildsAgainst(standard, neutral);
		for (const role of ROLES) {
			for (const answer of ["armor", "magicResist", "antiHeal"] as const)
				expect(builds[role]).not.toContain(answer);
		}
	});
});

describe("O3 · what the gold pays for (#338)", () => {
	const build = twice("crit");
	const first = catalog.crit.cost;
	const second = first + catalog.boots.cost;

	it("owns each item once the gold reaches its total, in the build's order", () => {
		expect(ownedItems(build, 0, catalog)).toEqual([]);
		expect(ownedItems(build, first - 1, catalog)).toEqual([]);
		expect(ownedItems(build, first, catalog)).toEqual(["crit"]);
		expect(ownedItems(build, second - 1, catalog)).toEqual(["crit"]);
		expect(ownedItems(build, second, catalog)).toEqual(["crit", "boots"]);
		expect(ownedItems(build, 1_000_000, catalog)).toEqual(build);
	});

	it("never gives fewer items for more gold (property)", async () => {
		const items = Object.keys(catalog) as Item[];
		await fc.assert(
			fc.property(
				fc.array(fc.constantFrom(...items), { minLength: 0, maxLength: 6 }),
				fc.nat({ max: 30_000 }),
				fc.nat({ max: 10_000 }),
				(own, gold, more) => {
					const before = ownedItems(own, gold, catalog);
					const after = ownedItems(own, gold + more, catalog);
					expect(after.length).toBeGreaterThanOrEqual(before.length);
					expect(after.slice(0, before.length)).toEqual(before);
				},
			),
		);
	});
});

describe("O4 · ability haste of the items (#338)", () => {
	it("adds the haste of each item, 0 without items", () => {
		expect(hasteOf([], catalog)).toBe(0);
		expect(hasteOf(["mage", "boots", "mage"], catalog)).toBe(
			catalog.mage.haste * 2 + catalog.boots.haste,
		);
	});
});
