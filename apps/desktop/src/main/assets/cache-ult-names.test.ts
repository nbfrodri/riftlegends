import { readFile, rm, writeFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
	ahriData,
	championData,
	networkError,
	response,
	spanishChampionData,
	useCacheFixture,
} from "./cache-test-kit";
import { activeCatalog } from "./store";

const ahriTile =
	"/lol-game-data/assets/ASSETS/Characters/Ahri/Skins/Base/Images/ahri_splash_tile_0.jpg";
const names = { en: "Spirit Rush", es: "Impulso espiritual" };

describe("#1288: each champion's ultimate named in English and Spanish", () => {
	const t = useCacheFixture();
	const { create, source } = t;

	it("names the ultimate from the game data of each language, reusing the file of the art", async () => {
		const cache = create();
		await cache.sync();
		expect(cache.getChampions()?.[0]?.ultimates).toEqual(names);
		const paths = t.requests.map(({ url }) => url.pathname);
		expect(paths.filter((path) => path === championData)).toHaveLength(1);
		expect(paths.filter((path) => path === spanishChampionData)).toHaveLength(
			1,
		);
		const manifest = JSON.parse(
			await readFile(source(t.version, "manifest.json"), "utf8"),
		);
		expect(manifest.ultimateNames).toBe(true);
		// Reopened from disk, the names are still there.
		expect((await activeCatalog(source()))?.catalog[0]?.ultimates).toEqual(
			names,
		);
	});

	it.each([
		["a null name", null],
		["an empty name", ""],
		["a name that is not text", 7],
		["a name too long", "x".repeat(129)],
		["a control character", "Spirit\u0007Rush"],
		["a bidi override", "Spirit\u202eRush"],
	])(
		"leaves the champion unnamed when one language has %s",
		async (_problem, name) => {
			t.override = async (url) =>
				url.pathname === spanishChampionData
					? response(ahriData(ahriTile, undefined, undefined, name))
					: undefined;
			const cache = create();
			expect(await cache.sync()).toEqual({
				state: "ready",
				version: t.version,
			});
			expect(cache.getChampions()?.[0]).not.toHaveProperty("ultimates");
		},
	);

	it("leaves the champion unnamed when its Spanish data is another champion's", async () => {
		t.override = async (url) =>
			url.pathname === spanishChampionData
				? response(
						ahriData(ahriTile, undefined, undefined, "Otro").replace(
							'"id":103',
							'"id":104',
						),
					)
				: undefined;
		const cache = create();
		expect(await cache.sync()).toEqual({ state: "ready", version: t.version });
		expect(cache.getChampions()?.[0]).not.toHaveProperty("ultimates");
	});

	it("leaves the champion unnamed when its Spanish data is missing", async () => {
		t.override = async (url) =>
			url.pathname === spanishChampionData ? response("", 404) : undefined;
		const cache = create();
		expect(await cache.sync()).toEqual({ state: "ready", version: t.version });
		expect(cache.getChampions()?.[0]).not.toHaveProperty("ultimates");
	});

	/** A cache made before #1288: no flag, no names file in its manifest. */
	async function oldCache() {
		await create().sync();
		const manifestPath = source(t.version, "manifest.json");
		const {
			ultimateNames: _flag,
			files: { "catalog/ultimates.json": _names, ...files },
			...manifest
		} = JSON.parse(await readFile(manifestPath, "utf8"));
		await rm(source(t.version, "catalog", "ultimates.json"));
		await writeFile(manifestPath, JSON.stringify({ ...manifest, files }));
		return manifestPath;
	}

	it("a cache from before the names gets them on the next sync, and nothing else", async () => {
		await oldCache();
		t.requests = [];
		const cache = create();
		expect(await cache.sync()).toEqual({ state: "ready", version: t.version });
		expect(cache.getChampions()?.[0]?.ultimates).toEqual(names);
		const paths = t.requests.map(({ url }) => url.pathname);
		expect(paths.filter((path) => /\.(png|jpg|svg)$/.test(path))).toEqual([]);
		expect(paths).toContain(spanishChampionData);
	});

	it("a download cut halfway leaves the installed catalog valid, and the next start finishes it", async () => {
		const manifestPath = await oldCache();
		const before = await readFile(manifestPath, "utf8");
		// English arrives, then the network drops before the Spanish file.
		t.override = async (url) => {
			if (url.pathname === spanishChampionData)
				throw networkError("ECONNRESET");
			return undefined;
		};
		expect(await create().sync(true)).toEqual({
			state: "ready",
			version: t.version,
		});
		expect(await readFile(manifestPath, "utf8")).toBe(before);
		const kept = await activeCatalog(source());
		expect(kept?.catalog[0]?.id).toBe("Ahri");
		expect(kept?.catalog[0]).not.toHaveProperty("ultimates");

		t.override = undefined;
		t.requests = [];
		const cache = create();
		expect(await cache.sync()).toEqual({ state: "ready", version: t.version });
		expect(cache.getChampions()?.[0]?.ultimates).toEqual(names);
		// The English file finished before the cut: it is not downloaded again.
		expect(t.requests.map(({ url }) => url.pathname)).not.toContain(
			championData,
		);
	});

	// #1531: behind Cloudflare a 403 is a block that can lift, not a missing file.
	it.each([503, 429, 403])(
		"a server error (%i) on the Spanish file is retried on the next start, not taken as no name",
		async (status) => {
			const manifestPath = await oldCache();
			t.override = async (url) =>
				url.pathname === spanishChampionData
					? response("busy", status)
					: undefined;
			expect(await create().sync(true)).toEqual({
				state: "ready",
				version: t.version,
			});
			const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
			expect(manifest.ultimateNames).toBeUndefined();

			t.override = undefined;
			const cache = create();
			await cache.sync();
			expect(cache.getChampions()?.[0]?.ultimates).toEqual(names);
		},
	);

	// #1531: a permanent failure is taken as tried for this patch.
	it.each([410])(
		"a %i on the Spanish file is not asked again and a manual sync is not an error",
		async (status) => {
			const manifestPath = await oldCache();
			t.override = async (url) =>
				url.pathname === spanishChampionData
					? response("gone", status)
					: undefined;
			expect(await create().sync()).toEqual({
				state: "ready",
				version: t.version,
			});
			const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
			expect(manifest.ultimateNames).toBe(true);
			t.requests = [];
			const cache = create();
			expect(await cache.sync()).toEqual({
				state: "ready",
				version: t.version,
			});
			expect(t.requests.map(({ url }) => url.pathname)).not.toContain(
				spanishChampionData,
			);
			expect(cache.getChampions()?.[0]).not.toHaveProperty("ultimates");
		},
	);

	it("a cache without the ultimate icons nor their names reads each champion's data once", async () => {
		await oldCache();
		const manifestPath = source(t.version, "manifest.json");
		const { ults: _flag, ...manifest } = JSON.parse(
			await readFile(manifestPath, "utf8"),
		);
		delete manifest.files["ults/Ahri.png"];
		await rm(source(t.version, "ults"), { recursive: true });
		await writeFile(manifestPath, JSON.stringify(manifest));
		t.requests = [];
		const cache = create();
		await cache.sync();
		expect(cache.getChampions()?.[0]?.ultimates).toEqual(names);
		const paths = t.requests.map(({ url }) => url.pathname);
		expect(paths.filter((path) => path === championData)).toHaveLength(1);
		expect(paths.filter((path) => path.endsWith("_r.png"))).toHaveLength(1);
	});

	it("a damaged names file leaves the catalog valid without names, and the next sync repairs it", async () => {
		await create().sync();
		await writeFile(source(t.version, "catalog", "ultimates.json"), "{oops");
		const kept = await activeCatalog(source());
		expect(kept?.catalog[0]?.id).toBe("Ahri");
		expect(kept?.catalog[0]).not.toHaveProperty("ultimates");
		expect(kept?.ultimateNames).toBe(false);
		const cache = create();
		await cache.sync();
		expect(cache.getChampions()?.[0]?.ultimates).toEqual(names);
	});

	it("a names file the manifest does not list yet (a crash before the manifest) is ignored", async () => {
		await oldCache();
		await writeFile(source(t.version, "catalog", "ultimates.json"), "{oops");
		const kept = await activeCatalog(source());
		expect(kept?.catalog[0]?.id).toBe("Ahri");
		expect(kept?.catalog[0]).not.toHaveProperty("ultimates");
		const cache = create();
		await cache.sync();
		expect(cache.getChampions()?.[0]?.ultimates).toEqual(names);
	});

	it("emptying the cache keeps the names with the rest of the catalog", async () => {
		const cache = create();
		await cache.sync();
		await cache.clear();
		expect(cache.getChampions()?.[0]?.ultimates).toEqual(names);
		expect((await activeCatalog(source()))?.catalog[0]?.ultimates).toEqual(
			names,
		);
	});
});
