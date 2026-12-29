import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
	ITEM_CATEGORIES,
	type ITEM_CHAMPION_KINDS,
	MAX_BUILD_ITEMS,
	MIN_BUILD_GAMES,
	MIN_PER_CATEGORY,
	type RealItemBuilds,
} from "@rift-legends/contracts/real-item-builds";
import type { CatalogChampion } from "./champion-content.ts";
import { championResolver } from "./champion-history.ts";
import type { CargoRow, Client } from "./client.ts";
import {
	type CatalogItem,
	categoriesOf,
	isFinished,
	itemResolver,
	itemsBody,
	itemsUrl,
	readItems,
} from "./item-catalog.ts";
import { roleOf } from "./normalization.ts";
import { compare } from "./queries.ts";
import { proScoreboards } from "./scoreboards.ts";

/**
 * The items pros buy per champion and role (plan 46, #1526), from the final
 * inventories of Leaguepedia's scoreboards. Only ids and categories are
 * published; the app shows names and icons from its own cache.
 */

type Kind = (typeof ITEM_CHAMPION_KINDS)[number];
type Role = RealItemBuilds["builds"][number]["role"];
type Category = (typeof ITEM_CATEGORIES)[number];

/** What `champions.json` says that decides a champion's kind. */
export interface ContentChampion {
	id: string;
	damage: string;
	archetypes: readonly string[];
	kit?: readonly string[] | undefined;
}

/**
 * `championKind` of the core, which plain node cannot load; a test keeps the
 * two equal for every real champion.
 */
export function kindOf(champion: ContentChampion): Kind {
	const has = (archetype: string) => champion.archetypes.includes(archetype);
	if (champion.damage === "utility" || champion.kit?.includes("enchanter"))
		return "enchanter";
	if (has("tank")) return "tank";
	if (has("carry") || has("hypercarry")) return "carry";
	if (has("engage")) return "engage";
	if (champion.damage === "magic") return "mage";
	return "assassin";
}

export const championKinds = (champions: readonly ContentChampion[]) =>
	champions
		.map(({ id, ...rest }) => ({ champion: id, kind: kindOf({ id, ...rest }) }))
		.sort((a, b) => compare(a.champion, b.champion));

/** Purchases per item of one list, and the games it counts. */
class Tally {
	games = 0;
	readonly counts = new Map<number, number>();

	add(ids: ReadonlySet<number>) {
		this.games++;
		for (const id of ids) this.counts.set(id, (this.counts.get(id) ?? 0) + 1);
	}

	/** The most bought first, ties by id. */
	ranked() {
		return [...this.counts]
			.sort(([a, x], [b, y]) => y - x || a - b)
			.map(([id]) => id);
	}
}

/** The top items, plus the top few of each category beyond them. */
function withEachCategory(
	ranked: readonly number[],
	categories: ReadonlyMap<number, readonly Category[]>,
) {
	const kept = new Set(ranked.slice(0, MAX_BUILD_ITEMS));
	for (const category of ITEM_CATEGORIES)
		for (const id of ranked
			.filter((id) => categories.get(id)?.includes(category))
			.slice(0, MIN_PER_CATEGORY))
			kept.add(id);
	return ranked.filter((id) => kept.has(id));
}

function tallyOf(map: Map<string, Tally>, key: string) {
	const tally = map.get(key) ?? new Tally();
	map.set(key, tally);
	return tally;
}

/** The finished items of a catalog that stand for some generic item. */
function categorized(items: readonly CatalogItem[]) {
	const categories = new Map<number, Category[]>();
	for (const item of items) {
		const of = categoriesOf(item);
		if (isFinished(item) && of.length) categories.set(item.id, of);
	}
	return categories;
}

/** Purchases by champion and role, by kind and role and by role. */
function tallyRows(
	input: readonly CargoRow[],
	catalog: readonly CatalogChampion[],
	kinds: ReadonlyMap<string, Kind>,
	items: readonly CatalogItem[],
	categories: ReadonlyMap<number, readonly Category[]>,
) {
	const resolveChampion = championResolver(catalog);
	const resolveItem = itemResolver(items);
	function purchases(row: CargoRow) {
		const bought = new Set<number>();
		const missing = new Set<string>();
		for (const name of (row.Items ?? "").split(";").map((n) => n.trim())) {
			if (!name) continue;
			const id = resolveItem(name);
			if (id === undefined) missing.add(name);
			else if (categories.has(id)) bought.add(id);
		}
		return { bought, missing };
	}

	const tallies = {
		byChampion: new Map<string, Tally>(),
		byKind: new Map<string, Tally>(),
		byRole: new Map<string, Tally>(),
	};
	const unmatched = new Map<string, number>();
	let rows = 0;
	let unmatchedRows = 0;
	for (const row of input) {
		const role =
			roleOf(row.IngameRole ?? undefined) ?? roleOf(row.Role ?? undefined);
		const champion = resolveChampion(row.Champion ?? "");
		if (!role || !champion) continue;
		rows++;
		const { bought, missing } = purchases(row);
		for (const name of missing)
			unmatched.set(name, (unmatched.get(name) ?? 0) + 1);
		if (missing.size) unmatchedRows++;
		tallyOf(tallies.byChampion, `${champion}/${role}`).add(bought);
		const kind = kinds.get(champion);
		if (kind) tallyOf(tallies.byKind, `${kind}/${role}`).add(bought);
		tallyOf(tallies.byRole, role).add(bought);
	}
	return { ...tallies, unmatched, rows, unmatchedRows };
}

/** Rows with `Champion`, `Role`/`IngameRole` and `Items`, as Cargo returns them. */
export function aggregateBuilds(
	input: readonly CargoRow[],
	catalog: readonly CatalogChampion[],
	kinds: ReadonlyMap<string, Kind>,
	items: readonly CatalogItem[],
) {
	const categories = categorized(items);
	const { byChampion, byKind, byRole, unmatched, rows, unmatchedRows } =
		tallyRows(input, catalog, kinds, items, categories);
	const lists = (map: Map<string, Tally>, rank: (tally: Tally) => number[]) =>
		[...map]
			.map(([key, tally]) => ({ key, tally, items: rank(tally) }))
			.filter(({ items }) => items.length)
			.sort((a, b) => compare(a.key, b.key));
	const fallback = (tally: Tally) =>
		withEachCategory(tally.ranked(), categories);
	const builds = lists(byChampion, (tally) =>
		tally.games >= MIN_BUILD_GAMES
			? tally.ranked().slice(0, MAX_BUILD_ITEMS)
			: [],
	).map(({ key, tally, items }) => {
		const [champion, role] = key.split("/") as [string, Role];
		return { champion, role, games: tally.games, items };
	});
	const kindLists = lists(byKind, fallback).map(({ key, items }) => {
		const [kind, role] = key.split("/") as [Kind, Role];
		return { kind, role, items };
	});
	const roleLists = lists(byRole, fallback).map(({ key, items }) => ({
		role: key as Role,
		items,
	}));
	const used = new Set(
		[...builds, ...kindLists, ...roleLists].flatMap(({ items }) => items),
	);
	return {
		builds,
		kinds: kindLists,
		roles: roleLists,
		items: [...used]
			.sort((a, b) => a - b)
			.map((id) => ({ id, categories: categories.get(id) as Category[] })),
		rows,
		unmatched,
		unmatchedRows,
	};
}

/** One list entry per line: the file stays small and its diffs readable. */
function serializeItemBuilds(file: RealItemBuilds) {
	const { provenance, ...lists } = file;
	const body = Object.entries(lists).map(
		([key, values]) =>
			`\t${JSON.stringify(key)}: [\n${values
				.map((value) => `\t\t${JSON.stringify(value)}`)
				.join(",\n")}\n\t]`,
	);
	const head = `\t"provenance": ${JSON.stringify(provenance, null, "\t").replaceAll("\n", "\n\t")}`;
	return `{\n${[head, ...body].join(",\n")}\n}\n`;
}

interface Sources {
	catalog: readonly CatalogChampion[];
	champions: readonly ContentChampion[];
}

export async function writeItemBuilds(
	options: { outputDir: string },
	{ catalog, champions }: Sources,
	season: number,
	through: string,
	patch: string,
	client: Client,
) {
	const url = itemsUrl(patch);
	const items = await client.get(url, readItems, itemsBody);
	const rows = await proScoreboards(client, season, through);
	const kinds = championKinds(champions);
	const result = aggregateBuilds(
		rows,
		catalog,
		new Map(kinds.map(({ champion, kind }) => [champion, kind])),
		items,
	);
	const file: RealItemBuilds = {
		provenance: {
			builds: {
				source: "Leaguepedia",
				domain: "lol.fandom.com",
				licence: "CC BY-SA 3.0",
				attribution:
					"Objetos terminados agregados por campeón y rol desde los marcadores de Leaguepedia (https://lol.fandom.com/wiki/Leaguepedia), CC BY-SA 3.0 Unported. No se guardan datos por partida, equipo ni jugador.",
				season,
				rows: result.rows,
				unmatched: result.unmatched.size,
				minGames: MIN_BUILD_GAMES,
				maxItems: MAX_BUILD_ITEMS,
			},
			items: {
				source: "CommunityDragon",
				patch,
				url,
				retrievedAt: client.queries.get(url) ?? "unknown",
			},
		},
		items: result.items,
		champions: kinds,
		builds: result.builds,
		kinds: result.kinds,
		roles: result.roles,
	};
	const path = join(options.outputDir, "item-builds.json");
	await mkdir(dirname(path), { recursive: true });
	await writeFile(path, serializeItemBuilds(file));
	return {
		builds: result.builds.length,
		rows: result.rows,
		unmatchedRows: result.unmatchedRows,
		unmatched: [...result.unmatched].sort(
			([a, x], [b, y]) => y - x || compare(a, b),
		),
	};
}
