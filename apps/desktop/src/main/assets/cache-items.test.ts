import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
	itemCatalog,
	itemIcon,
	items,
	jpeg,
	networkError,
	response,
	useCacheFixture,
} from "./cache-test-kit";
import { readManifestFile } from "./disk";
import itemBuilds from "./item-builds.fixture.json";

const names = {
	"3031": { en: "Infinity Edge", es: "Filo infinito" },
	"3075": { en: "Thornmail", es: "Armadura de espinas" },
	"3157": { en: "Zhonya's Hourglass", es: "Reloj de arena de Zhonya" },
};
const withIcons = Object.fromEntries(
	Object.entries(names).map(([id, name]) => [id, { ...name, icon: true }]),
);
/** The fixture naming only `ids`, valid for the builds' contract. */
const onlyItems = (...ids: number[]) => ({
	...itemBuilds,
	items: itemBuilds.items.filter(({ id }) => ids.includes(id)),
	builds: [],
	kinds: [],
	roles: [],
});
const thornmail = itemIcon("3075_tank_t3_thornmail.png");

// Plan 46, issue B (#1527): names and icons of the items the builds name.
describe("#1527: real item names and icons in the cache", () => {
	const t = useCacheFixture();
	const { create, source } = t;
	const paths = () => t.requests.map(({ url }) => url.pathname);
	const manifestPath = () => source(t.version, "manifest.json");
	const readManifest = async () =>
		JSON.parse(await readFile(manifestPath(), "utf8"));

	it("only opens a manifest with a file map for updates", async () => {
		await create().sync();
		const folder = source(t.version);
		expect((await readManifestFile(folder))?.path).toBe(manifestPath());
		await writeFile(manifestPath(), JSON.stringify({ files: [] }));
		expect(await readManifestFile(folder)).toBeUndefined();
	});

	it("downloads both catalogs of the patch and keeps only the names and icons of the builds' items", async () => {
		t.itemBuilds = itemBuilds;
		const cache = create();
		expect(await cache.sync()).toEqual({ state: "ready", version: t.version });
		expect(paths().filter((path) => path.endsWith("/items.json"))).toEqual([
			itemCatalog("default"),
			itemCatalog("es_es"),
		]);
		expect(
			JSON.parse(
				await readFile(source(t.version, "catalog", "items.json"), "utf8"),
			),
		).toEqual(names);
		expect(
			(await readdir(source(t.version, "items")))
				.filter((file) => file.endsWith(".png"))
				.sort(),
		).toEqual(["3031.png", "3075.png", "3157.png"]);
		// Lower-cased under the known folder; nothing for items no build names.
		expect(paths()).toContain(thornmail);
		expect(paths().some((path) => path.includes("1001_"))).toBe(false);
		expect(paths().some((path) => path.includes("223031"))).toBe(false);
		expect(await cache.getItems()).toEqual(withIcons);
	});

	it.each([
		[
			"a parent folder",
			"/lol-game-data/assets/ASSETS/Items/Icons2D/../../../x.png",
		],
		[
			"an encoded parent folder",
			"/lol-game-data/assets/ASSETS/Items/Icons2D/%2e%2e/x.png",
		],
		[
			"another host",
			"https://example.com/lol-game-data/assets/ASSETS/Items/Icons2D/x.png",
		],
		["another folder", "/lol-game-data/assets/ASSETS/Characters/Ahri/x.png"],
		["another format", "/lol-game-data/assets/ASSETS/Items/Icons2D/3075.jpg"],
		["a query", "/lol-game-data/assets/ASSETS/Items/Icons2D/3075.png?x=1"],
		["no text", 3075],
	])(
		"an icon path with %s leaves the item named but without icon",
		async (_case, iconPath) => {
			t.itemBuilds = itemBuilds;
			t.override = async (url) =>
				url.pathname.endsWith("/items.json")
					? response(
							JSON.stringify(
								items(url.pathname.includes("/es_es/")).map((item) =>
									item.id === 3075 ? { ...item, iconPath } : item,
								),
							),
						)
					: undefined;
			const cache = create();
			expect(await cache.sync()).toEqual({
				state: "ready",
				version: t.version,
			});
			expect(t.requests.some(({ url }) => url.hostname === "example.com")).toBe(
				false,
			);
			expect(
				paths().filter((path) => path.includes("items/icons2d")),
			).toHaveLength(2);
			expect((await cache.getItems())["3075"]).toEqual({
				...names["3075"],
				icon: false,
			});
		},
	);

	it("an icon that is not a real PNG is dropped and the item stays without icon", async () => {
		t.itemBuilds = itemBuilds;
		t.override = async (url) =>
			url.pathname === thornmail ? response(jpeg) : undefined;
		const cache = create();
		expect(await cache.sync()).toEqual({ state: "ready", version: t.version });
		expect((await cache.getItems())["3075"]).toEqual({
			...names["3075"],
			icon: false,
		});
		expect(await readdir(source(t.version, "items"))).not.toContain("3075.png");
	});

	it("an item whose names are invalid in one language is left out", async () => {
		t.itemBuilds = itemBuilds;
		t.override = async (url) =>
			url.pathname === itemCatalog("es_es")
				? response(
						JSON.stringify(
							items(true).map((item) =>
								item.id === 3031 ? { ...item, name: "Filo‮infinito" } : item,
							),
						),
					)
				: undefined;
		const cache = create();
		await cache.sync();
		expect(await cache.getItems()).not.toHaveProperty("3031");
		expect(await cache.getItems()).toHaveProperty("3075");
	});

	it("without builds (or with an invalid file) nothing about items is asked for", async () => {
		t.itemBuilds = { items: [{ id: 3031 }] };
		const cache = create();
		expect(await cache.sync()).toEqual({ state: "ready", version: t.version });
		expect(paths().some((path) => path.includes("items"))).toBe(false);
		expect(await cache.getItems()).toEqual({});
	});

	/** A cache made before plan 46: no item in its manifest nor on disk. */
	async function oldCache() {
		await create().sync();
		t.requests = [];
		t.itemBuilds = itemBuilds;
		return readFile(manifestPath(), "utf8");
	}

	it("a cache from before the items only downloads them, and the app opens without waiting", async () => {
		await oldCache();
		const cache = create();
		const progress: unknown[] = [];
		cache.subscribe((event) => progress.push(event));
		expect(await cache.sync(true)).toEqual({
			state: "ready",
			version: t.version,
		});
		// The installed catalog opened the app before the download (#1183).
		expect(progress[1]).toMatchObject({ cachedVersion: t.version });
		expect(paths().filter((path) => /\.(jpg|svg)$/.test(path))).toEqual([]);
		expect(paths().filter((path) => path.endsWith(".png"))).toHaveLength(3);
		expect(await cache.getItems()).toEqual(withIcons);
		// Complete now: the next start asks for nothing.
		t.requests = [];
		await create().sync();
		expect(paths().some((path) => path.includes("items"))).toBe(false);
	});

	it("new items in the builds only download what is missing", async () => {
		t.itemBuilds = onlyItems(3031, 3075);
		await create().sync();
		t.itemBuilds = itemBuilds;
		t.requests = [];
		const cache = create();
		await cache.sync();
		expect(paths().filter((path) => path.includes("items/icons2d"))).toEqual([
			itemIcon("3157_mage_t3_zhonyashourglass.png"),
		]);
		expect(await cache.getItems()).toEqual(withIcons);
	});

	it("offline, a cache from before the items opens as it was and the next start completes it", async () => {
		const before = await oldCache();
		t.override = async () => {
			throw networkError("ENETUNREACH");
		};
		const cache = create();
		expect(await cache.sync(true)).toEqual({
			state: "ready",
			version: t.version,
		});
		expect(await readFile(manifestPath(), "utf8")).toBe(before);
		expect(await cache.getItems()).toEqual({});
		t.override = undefined;
		await cache.sync();
		expect(await cache.getItems()).toEqual(withIcons);
	});

	// #1531: behind Cloudflare a 403 is a block that can lift, not a missing file.
	it.each([503, 429, 403])(
		"a server error (%i) on a catalog is retried on the next start, not taken as no items",
		async (status) => {
			const before = await oldCache();
			t.override = async (url) =>
				url.pathname === itemCatalog("es_es")
					? response("busy", status)
					: undefined;
			expect(await create().sync(true)).toEqual({
				state: "ready",
				version: t.version,
			});
			expect(await readFile(manifestPath(), "utf8")).toBe(before);
			t.override = undefined;
			const cache = create();
			await cache.sync();
			expect(await cache.getItems()).toEqual(withIcons);
		},
	);

	it("a patch without item catalog (404) is not asked again", async () => {
		t.itemBuilds = itemBuilds;
		t.override = async (url) =>
			url.pathname.endsWith("/items.json") ? response("", 404) : undefined;
		const cache = create();
		expect(await cache.sync()).toEqual({ state: "ready", version: t.version });
		expect(await cache.getItems()).toEqual({});
		t.requests = [];
		await create().sync();
		expect(paths().some((path) => path.includes("items"))).toBe(false);
	});

	// #1531: a permanent failure is taken as tried for this patch.
	it.each([
		["a 410", () => response("gone", 410)],
		["invalid JSON", () => response("{oops")],
		["JSON that is not a list", () => response("{}")],
	])(
		"a catalog with %s is not asked again and a manual sync is not an error",
		async (_case, failure) => {
			await oldCache();
			t.override = async (url) =>
				url.pathname === itemCatalog("es_es") ? failure() : undefined;
			expect(await create().sync()).toEqual({
				state: "ready",
				version: t.version,
			});
			expect((await readManifest()).items).toEqual([3031, 3075, 3157]);
			t.requests = [];
			const cache = create();
			expect(await cache.sync()).toEqual({
				state: "ready",
				version: t.version,
			});
			expect(paths().some((path) => path.includes("items"))).toBe(false);
			expect(await cache.getItems()).toEqual({});
		},
	);

	it("a catalog gone (410) while repairing a damaged icon keeps the cached name", async () => {
		t.itemBuilds = itemBuilds;
		await create().sync();
		await writeFile(source(t.version, "items", "3075.png"), "oops");
		t.override = async (url) =>
			url.pathname === itemCatalog("es_es") ? response("gone", 410) : undefined;
		const cache = create();
		expect(await cache.sync()).toEqual({ state: "ready", version: t.version });
		expect(await cache.getItems()).toEqual({
			...withIcons,
			"3075": { ...names["3075"], icon: false },
		});
	});

	it("a damaged icon is downloaded again alone, without holding the start", async () => {
		t.itemBuilds = itemBuilds;
		await create().sync();
		await writeFile(source(t.version, "items", "3075.png"), "oops");
		t.requests = [];
		const cache = create();
		const progress: unknown[] = [];
		cache.subscribe((event) => progress.push(event));
		expect(await cache.sync(true)).toEqual({
			state: "ready",
			version: t.version,
		});
		expect(progress[1]).toMatchObject({ cachedVersion: t.version });
		expect(paths().filter((path) => path.endsWith(".png"))).toEqual([
			thornmail,
		]);
		expect(await cache.getItems()).toEqual(withIcons);
	});

	it("a damaged names file leaves the catalog valid and the next sync downloads the items again", async () => {
		t.itemBuilds = itemBuilds;
		await create().sync();
		await writeFile(source(t.version, "catalog", "items.json"), "{oops");
		const cache = create();
		expect(await cache.getItems()).toEqual({});
		expect(await cache.sync()).toEqual({ state: "ready", version: t.version });
		expect(cache.getChampions()?.[0]?.id).toBe("Ahri");
		expect(await cache.getItems()).toEqual(withIcons);
	});

	it("emptying the cache deletes the item icons and the next sync downloads them again", async () => {
		t.itemBuilds = itemBuilds;
		const cache = create();
		await cache.sync();
		await cache.clear();
		expect(await cache.getItems()).toEqual({});
		await expect(readdir(source(t.version, "items"))).rejects.toMatchObject({
			code: "ENOENT",
		});
		t.requests = [];
		expect(await cache.sync()).toEqual({ state: "ready", version: t.version });
		expect(paths()).toContain(thornmail);
		expect(await cache.getItems()).toEqual(withIcons);
	});

	it("keeps the manifest valid with the items listed", async () => {
		t.itemBuilds = itemBuilds;
		await create().sync();
		const manifest = await readManifest();
		expect(manifest.items).toEqual([3031, 3075, 3157]);
		expect(Object.keys(manifest.files)).toEqual(
			expect.arrayContaining(["catalog/items.json", "items/3031.png"]),
		);
		await rm(source(t.version, "items", "3031.png"));
		// A missing icon never invalidates the champion catalog.
		const cache = create();
		expect(await cache.sync(true)).toEqual({
			state: "ready",
			version: t.version,
		});
		expect(cache.getChampions()?.[0]?.id).toBe("Ahri");
	});

	it.each([503, 429, 403])(
		"an icon with a server error (%i) keeps its name and is asked again on the next start",
		async (status) => {
			t.itemBuilds = itemBuilds;
			t.override = async (url) =>
				url.pathname === thornmail ? response("busy", status) : undefined;
			const cache = create();
			expect(await cache.sync()).toEqual({
				state: "ready",
				version: t.version,
			});
			expect((await cache.getItems())["3075"]).toEqual({
				...names["3075"],
				icon: false,
			});
			expect((await readManifest()).items).toEqual([3031, 3157]);
			t.override = undefined;
			t.requests = [];
			await create().sync();
			expect(paths().filter((path) => path.endsWith(".png"))).toEqual([
				thornmail,
			]);
			expect(await cache.getItems()).toEqual(withIcons);
		},
	);

	it("offline, a damaged or deleted icon is not announced", async () => {
		t.itemBuilds = itemBuilds;
		await create().sync();
		await writeFile(source(t.version, "items", "3075.png"), "oops");
		await rm(source(t.version, "items", "3157.png"));
		t.override = async () => {
			throw networkError("ENETUNREACH");
		};
		const cache = create();
		expect((await cache.getItems())["3075"]?.icon).toBe(false);
		expect((await cache.getItems())["3157"]?.icon).toBe(false);
		expect(await cache.sync(true)).toEqual({
			state: "ready",
			version: t.version,
		});
		expect((await cache.getItems())["3031"]?.icon).toBe(true);
		expect((await cache.getItems())["3075"]?.icon).toBe(false);
	});

	it("a cut between the names file and the manifest is recovered by downloading the items again", async () => {
		t.itemBuilds = onlyItems(3031, 3075);
		await create().sync();
		const before = await readFile(manifestPath(), "utf8");
		// addItems wrote the new names, then the process died before the manifest.
		await writeFile(
			source(t.version, "catalog", "items.json"),
			JSON.stringify(names),
		);
		expect(await readFile(manifestPath(), "utf8")).toBe(before);
		const cache = create();
		expect(await cache.getItems()).toEqual({});
		t.itemBuilds = itemBuilds;
		t.requests = [];
		const next = create();
		expect(await next.sync(true)).toEqual({
			state: "ready",
			version: t.version,
		});
		expect(paths()).toContain(itemCatalog("es_es"));
		expect(await next.getItems()).toEqual(withIcons);
		expect((await readManifest()).items).toEqual([3031, 3075, 3157]);
	});
});
