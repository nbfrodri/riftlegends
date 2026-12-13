import { ITEM_CATEGORIES } from "@rift-legends/contracts/real-item-builds";
import { ITEM_MANUAL } from "./item-manual.ts";

/**
 * The item catalog of CommunityDragon (plan 46), used only to turn
 * Leaguepedia's item names into ids and to give each item the generic items
 * of the simulation it stands for. Names stay in the local cache: the repo
 * gets ids and categories.
 */

type Category = (typeof ITEM_CATEGORIES)[number];

export interface CatalogItem {
	id: number;
	name: string;
	inStore: boolean;
	from: number[];
	to: number[];
	/** CommunityDragon's own categories (`Boots`, `CriticalStrike`...). */
	categories: string[];
	/** The description applies Grievous Wounds (`<keyword>… Wounds</keyword>`). */
	wounds: boolean;
}

export const itemsUrl = (patch: string) =>
	`https://raw.communitydragon.org/${patch}/plugins/rcp-be-lol-game-data/global/default/v1/items.json`;

/** ARAM (22xxxx), Arena (77xxxx) and other modes copy Rift items with big ids. */
const RIFT_IDS_BELOW = 100_000;

const ids = (value: unknown) =>
	Array.isArray(value) && value.every(Number.isInteger)
		? (value as number[])
		: undefined;
const strings = (value: unknown) =>
	Array.isArray(value) && value.every((entry) => typeof entry === "string")
		? (value as string[])
		: undefined;

function readItem(entry: unknown): CatalogItem {
	const { id, name, inStore, from, to, categories, description, wounds } =
		(entry ?? {}) as Record<string, unknown>;
	const item = {
		id,
		name,
		inStore,
		from: ids(from),
		to: ids(to),
		categories: strings(categories),
		wounds:
			typeof wounds === "boolean"
				? wounds
				: /<keyword>[^<]*Wounds<\/keyword>/.test(String(description)),
	};
	if (
		!Number.isInteger(item.id) ||
		typeof item.name !== "string" ||
		typeof item.inStore !== "boolean" ||
		!item.from ||
		!item.to ||
		!item.categories
	)
		throw new Error(`Invalid item: ${JSON.stringify(id)}`);
	return item as CatalogItem;
}

/** The full CommunityDragon list, or the `{ items }` the cache keeps. */
export function readItems(body: unknown): CatalogItem[] {
	const reduced = (body as { items?: unknown } | null)?.items;
	const entries = Array.isArray(reduced) ? reduced : body;
	if (!Array.isArray(entries) || !entries.length)
		throw new Error("Invalid item catalog");
	return entries.map(readItem);
}

export const itemsBody = (items: readonly CatalogItem[]) => ({ items });

const nameKey = (name: string) =>
	name
		.trim()
		.toLowerCase()
		.replace(/[’‘`´]/g, "'");

/**
 * Leaguepedia name to a Rift item: the one in the shop, the smallest id
 * first; out of the shop (transformed items such as Muramana, or items gone
 * by the pinned patch) only when no item in the shop has the name.
 */
export function itemResolver(items: readonly CatalogItem[]) {
	const byName = new Map<string, number>();
	const rift = items
		.filter(({ id }) => id < RIFT_IDS_BELOW)
		.sort((a, b) => Number(b.inStore) - Number(a.inStore) || a.id - b.id);
	for (const { id, name } of rift)
		if (!byName.has(nameKey(name))) byName.set(nameKey(name), id);
	return (name: string) => byName.get(nameKey(name));
}

const NEVER_FINISHED = ["Consumable", "Trinket"];

/**
 * An item a player ends with: one without upgrade, boots from the second
 * tier up and the finished support items. Components, consumables, wards,
 * trinkets and lane or jungle starters are not.
 */
export function isFinished(item: CatalogItem) {
	const has = (category: string) => item.categories.includes(category);
	if (NEVER_FINISHED.some(has)) return false;
	if (has("Boots")) return item.from.length > 0;
	if (item.to.length) return false;
	// Starters are built from nothing; finished support items come from one.
	const starter = (has("Lane") || has("Jungle")) && !item.from.length;
	return !starter;
}

/** The generic items an item stands for, in the order of `ITEM_CATEGORIES`. */
export function categoriesOf(item: CatalogItem): Category[] {
	const manual = ITEM_MANUAL[item.id];
	if (manual) return [...manual.categories];
	const has = (category: string) => item.categories.includes(category);
	if (has("Boots")) return ["boots"];
	const crit = has("CriticalStrike");
	const damage = has("Damage") || has("SpellDamage") || crit;
	const rules: Record<Category, boolean> = {
		boots: false,
		crit,
		fighter: has("Damage") && !crit,
		mage: has("SpellDamage"),
		tank: has("Health") && (has("Armor") || has("SpellBlock")) && !damage,
		// Gold counts only on the support items (the lane quest line).
		utility:
			has("Aura") ||
			(has("GoldPer") && has("Lane")) ||
			(has("ManaRegen") && !has("Damage") && !crit),
		armor: has("Armor"),
		magicResist: has("SpellBlock"),
		antiHeal: item.wounds,
	};
	return ITEM_CATEGORIES.filter((category) => rules[category]);
}
