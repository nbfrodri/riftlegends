import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	ITEM_CHAMPION_KINDS,
	MAX_BUILD_ITEMS,
	MIN_BUILD_GAMES,
	realItemBuildsSchema,
} from "@rift-legends/contracts/real-item-builds";
import { SUMMONER_SPELLS } from "@rift-legends/contracts/real-summoners";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
	CHAMPION_KINDS,
	championKind,
} from "../../packages/core/pipeline-checks.ts";
import { Client, OfflineCacheMiss } from "./client.ts";
import {
	aggregateBuilds,
	type ContentChampion,
	championKinds,
	kindOf,
	writeItemBuilds,
} from "./item-builds.ts";
import { categoriesOf, readItems } from "./item-catalog.ts";
import { acquireSummoners } from "./summoners.ts";

let dir: string;
beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "item-builds-"));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const real = (path: string) =>
	readFile(new URL(path, import.meta.url), "utf8").then(JSON.parse);
const cdragon: unknown = await real("./fixtures/communitydragon/items.json");
const items = readItems(cdragon);

const catalog = [
	{ id: "Jinx", key: 222, classes: [] },
	{ id: "Ahri", key: 103, classes: [] },
	{ id: "Ornn", key: 516, classes: [] },
];
const champions: ContentChampion[] = [
	{ id: "Jinx", damage: "physical", archetypes: ["carry"], kit: ["aoe"] },
	{ id: "Ahri", damage: "magic", archetypes: ["pick"], kit: [] },
	{ id: "Ornn", damage: "mixed", archetypes: ["tank"], kit: [] },
];
const kinds = new Map(
	championKinds(champions).map(({ champion, kind }) => [champion, kind]),
);

const row = (champion: string, role: string, ...names: string[]) => ({
	Champion: champion,
	Role: role,
	IngameRole: role,
	Spells: "Flash,Ignite",
	Items: names.join(";"),
});
const many = (n: number, ...args: Parameters<typeof row>) =>
	Array.from({ length: n }, () => row(...args));

describe("aggregateBuilds", () => {
	test("ranks a champion's finished items by purchases, ties by id", () => {
		const { builds } = aggregateBuilds(
			[
				...many(6, "Jinx", "Bot", "Infinity Edge", "Berserker's Greaves"),
				...many(4, "Jinx", "Bot", "Mortal Reminder", "Guardian Angel"),
			],
			catalog,
			kinds,
			items,
		);
		expect(builds).toEqual([
			{
				champion: "Jinx",
				role: "bot",
				games: 10,
				items: [3006, 3031, 3026, 3033],
			},
		]);
	});
	test("needs the minimum games of the champion in the role", () => {
		const { builds } = aggregateBuilds(
			[
				...many(MIN_BUILD_GAMES, "Jinx", "Bot", "Infinity Edge"),
				...many(MIN_BUILD_GAMES - 1, "Jinx", "Mid", "Infinity Edge"),
			],
			catalog,
			kinds,
			items,
		);
		expect(builds.map(({ role }) => role)).toEqual(["bot"]);
	});
	test(`keeps at most ${MAX_BUILD_ITEMS} items per champion`, () => {
		const finished = items
			.filter(({ id }) => id < 100_000)
			.map(({ name }) => name);
		const { builds } = aggregateBuilds(
			many(MIN_BUILD_GAMES, "Ornn", "Top", ...finished),
			catalog,
			kinds,
			items,
		);
		expect(builds[0]?.items).toHaveLength(MAX_BUILD_ITEMS);
	});
	test("ignores empty slots, components, wards and repeats in a row", () => {
		const { builds, unmatched } = aggregateBuilds(
			many(
				MIN_BUILD_GAMES,
				"Ahri",
				"Mid",
				"Zhonya's Hourglass",
				"",
				"Zhonya's Hourglass",
				"Bramble Vest",
				"Control Ward",
				"Boots",
			),
			catalog,
			kinds,
			items,
		);
		expect(builds[0]?.items).toEqual([3157]);
		expect(unmatched).toEqual(new Map());
	});
	test("counts and lists the names without an id, and never adds them", () => {
		const { builds, unmatched, unmatchedRows, rows } = aggregateBuilds(
			[
				...many(MIN_BUILD_GAMES, "Ahri", "Mid", "Rabadon's Deathcap"),
				...many(3, "Ahri", "Mid", "Warden's Mail", "Rabadon's Deathcap"),
				...many(2, "Nobody", "Mid", "Warden's Mail"),
			],
			catalog,
			kinds,
			items,
		);
		expect(rows).toBe(13);
		expect(unmatched).toEqual(new Map([["Warden's Mail", 3]]));
		expect(unmatchedRows).toBe(3);
		expect(builds[0]?.items).toEqual([3089]);
	});
	test("kind and role lists add every row, and keep items of each category", () => {
		const crit = ["Infinity Edge", "Mortal Reminder"];
		const {
			kinds: byKind,
			roles,
			builds,
		} = aggregateBuilds(
			[
				// Under the minimum for its own list, but counted by kind and role.
				...many(3, "Jinx", "Bot", ...crit),
				...many(9, "Ornn", "Bot", "Thornmail", "Heartsteel"),
			],
			catalog,
			kinds,
			items,
		);
		expect(builds).toEqual([]);
		expect(byKind).toEqual([
			{ kind: "carry", role: "bot", items: [3031, 3033] },
			{ kind: "tank", role: "bot", items: [3075, 3084] },
		]);
		expect(roles).toEqual([{ role: "bot", items: [3075, 3084, 3031, 3033] }]);
	});
	test("a role list goes past 12 items to keep 4 of each category", () => {
		// Many items bought often, and three of the four fighters bought once.
		const fighters = ["Sundered Sky", "Spear of Shojin", "Death's Dance"];
		const others = items
			.filter(({ id }) => id < 100_000)
			.filter(
				(item) =>
					item.name === "Guardian Angel" ||
					!categoriesOf(item).includes("fighter"),
			)
			.map(({ name }) => name);
		const { roles } = aggregateBuilds(
			[
				...many(5, "Ornn", "Top", ...others),
				...many(1, "Ornn", "Top", ...fighters),
			],
			catalog,
			kinds,
			items,
		);
		const top = roles[0]?.items ?? [];
		expect(top.length).toBeGreaterThan(MAX_BUILD_ITEMS);
		expect(top).toEqual(expect.arrayContaining([6610, 3161, 6333]));
	});
	test("lists the categories of every item it uses, and only those", () => {
		const { items: used } = aggregateBuilds(
			many(MIN_BUILD_GAMES, "Ornn", "Top", "Thornmail", "Mercury's Treads"),
			catalog,
			kinds,
			items,
		);
		expect(used).toEqual([
			{ id: 3075, categories: ["tank", "armor", "antiHeal"] },
			{ id: 3111, categories: ["boots"] },
		]);
	});
});

describe("champion kinds", () => {
	test("match the core's championKind for every real champion", async () => {
		expect(ITEM_CHAMPION_KINDS).toEqual(CHAMPION_KINDS);
		const all: (NonNullable<Parameters<typeof championKind>[0]> & {
			id: string;
		})[] = await real(
			"../../packages/core/content/real/champions/champions.json",
		);
		for (const champion of all)
			expect([champion.id, kindOf(champion)]).toEqual([
				champion.id,
				championKind(champion),
			]);
	});
});

describe("writeItemBuilds", () => {
	const rows = [
		...many(MIN_BUILD_GAMES, "Jinx", "Bot", "Infinity Edge", "Boots"),
		...many(MIN_BUILD_GAMES, "Ornn", "Top", "Thornmail"),
		...many(2, "Ahri", "Mid", "Zhonya's Hourglass", "Warden's Mail"),
		// Every role, so the summoners command can finish on the same rows.
		{ ...row("Ornn", "Jungle", "Thornmail"), Spells: "Flash,Smite" },
		row("Ornn", "Support", "Bloodsong"),
	];
	const fetcher = () =>
		vi.fn<typeof globalThis.fetch>(async (input) => {
			const url = new URL(String(input));
			if (url.hostname === "lol.fandom.com")
				return Response.json({
					cargoquery: rows.map((title) => ({ title })),
				});
			if (url.pathname.endsWith("items.json")) return Response.json(cdragon);
			return Response.json(
				SUMMONER_SPELLS.map((name, id) => ({
					id,
					name,
					cooldown: 100,
					gameModes: ["CLASSIC"],
				})),
			);
		});
	const run = (client: Client) =>
		writeItemBuilds(
			{ outputDir: dir },
			{ catalog, champions },
			2026,
			"2026-12-13",
			"16.23",
			client,
		);
	const cache = () => join(dir, "cache");

	test("shares the summoners query and asks for no game, team or player", async () => {
		const fetch = fetcher();
		const client = new Client({
			cacheDir: cache(),
			fetch,
			sleep: async () => {},
		});
		const summoners = await acquireSummoners(
			client,
			catalog,
			2026,
			"2026-12-13",
			"16.23",
		);
		expect(summoners.rows).toBe(rows.length);
		const wiki = () =>
			fetch.mock.calls.filter(([url]) => String(url).includes("fandom"));
		expect(wiki()).toHaveLength(1);
		await run(client);
		expect(wiki()).toHaveLength(1);
		const fields =
			new URL(String(wiki()[0]?.[0])).searchParams.get("fields") ?? "";
		expect(fields).toContain("SP.Items");
		for (const forbidden of ["Link", "Name", "Team", "GameId", "Player"])
			expect(fields).not.toContain(forbidden);
		for (const name of await readdir(cache()))
			expect(await readFile(join(cache(), name), "utf8")).not.toMatch(
				/iconPath|mainText/,
			);
	});

	test("publishes a valid file and the same bytes offline", async () => {
		const result = await run(
			new Client({
				cacheDir: cache(),
				fetch: fetcher(),
				sleep: async () => {},
			}),
		);
		expect(result).toMatchObject({
			builds: 2,
			unmatched: [["Warden's Mail", 2]],
		});
		const path = join(dir, "item-builds.json");
		const first = await readFile(path, "utf8");
		const file = realItemBuildsSchema.parse(JSON.parse(first));
		expect(file.provenance.builds).toMatchObject({ rows: 24, unmatched: 1 });
		expect(file.champions).toEqual([
			{ champion: "Ahri", kind: "mage" },
			{ champion: "Jinx", kind: "carry" },
			{ champion: "Ornn", kind: "tank" },
		]);
		const offline = vi.fn<typeof globalThis.fetch>();
		await run(new Client({ cacheDir: cache(), offline: true, fetch: offline }));
		expect(await readFile(path, "utf8")).toBe(first);
		expect(offline).not.toHaveBeenCalled();
		await expect(
			run(new Client({ cacheDir: join(dir, "empty"), offline: true })),
		).rejects.toThrow(OfflineCacheMiss);
	});
});

describe("the published item-builds.json", () => {
	const path = "../../packages/core/content/real/item-builds.json";

	test("validates, keeps only ids and categories and fits in 64 KB", async () => {
		const text = await readFile(new URL(path, import.meta.url), "utf8");
		expect(Buffer.byteLength(text)).toBeLessThanOrEqual(64 * 1024);
		const file = realItemBuildsSchema.parse(JSON.parse(text));
		expect(file.builds.length).toBeGreaterThan(0);
		expect(text).not.toMatch(/"(name|icon|iconPath|description)"/);
	});

	test("lists every real champion, and only real ones", async () => {
		const file = realItemBuildsSchema.parse(await real(path));
		const all: ContentChampion[] = await real(
			"../../packages/core/content/real/champions/champions.json",
		);
		expect(file.champions.map(({ champion }) => champion).sort()).toEqual(
			all.map(({ id }) => id).sort(),
		);
	});
});
