import { chmod, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { networkError, portrait, useCacheFixture } from "./cache-test-kit";

// Plan 32, C2 and C3: what the cache takes on disk, and clearing it (#748:
// the champion catalog stays, so the app opens offline with the fallback art).
describe("main asset cache size and clear", () => {
	const t = useCacheFixture();
	const assets = () => join(t.profile, "assets");

	it("C2 a profile without a cache takes 0 bytes", async () => {
		expect(await t.create().size()).toBe(0);
	});

	it("C2 adds up every file under userData/assets", async () => {
		const cache = t.create();
		await cache.sync();
		const synced = await cache.size();
		expect(synced).toBeGreaterThan(0);
		await mkdir(join(assets(), "photos", "players"), { recursive: true });
		await writeFile(
			join(assets(), "photos", "players", "x.png"),
			"a".repeat(1000),
		);
		expect(await cache.size()).toBe((synced ?? 0) + 1000);
	});

	it.skipIf(process.platform === "win32")(
		"C2 an unreadable cache folder cannot be measured",
		async () => {
			await mkdir(join(assets(), "logos"), { recursive: true });
			await chmod(join(assets(), "logos"), 0o000);
			try {
				expect(await t.create().size()).toBeNull();
			} finally {
				await chmod(join(assets(), "logos"), 0o755);
			}
		},
	);

	const cleared = () => ({
		state: "ready" as const,
		version: t.version,
		incomplete: true as const,
	});
	const offline = () => {
		t.override = async () => {
			throw networkError("ENETUNREACH");
		};
	};
	const files = async (...parts: string[]) =>
		(await readdir(join(assets(), ...parts))).sort();

	/** A synced cache plus a logo, a photo and a sound on disk. */
	async function synced() {
		const cache = t.create();
		expect(await cache.sync()).toEqual({ state: "ready", version: t.version });
		for (const folder of ["logos", "photos", "leagues", "sounds"]) {
			await mkdir(join(assets(), folder), { recursive: true });
			await writeFile(join(assets(), folder, "x.bin"), "a");
		}
		return cache;
	}

	it("C3 clearing keeps the champion catalog and deletes the rest", async () => {
		const cache = await synced();
		const catalog = cache.getChampions();
		expect(catalog).not.toBeNull();

		expect(await cache.clear()).toEqual(cleared());
		expect(cache.getStatus()).toEqual(cleared());
		expect(cache.getChampions()).toEqual(catalog);
		expect(await files()).toEqual(["cdragon"]);
		expect(await files("cdragon")).toEqual([t.version, "current.json"]);
		expect(await files("cdragon", t.version)).toEqual([
			"catalog",
			"manifest.json",
		]);
		expect(await files("cdragon", t.version, "catalog")).toEqual([
			"en.json",
			"es.json",
			"ultimates.json",
		]);
	});

	it("C3 cleared and offline, the kept catalog opens with the fallback art", async () => {
		const cache = await synced();
		const catalog = cache.getChampions();
		await cache.clear();
		offline();
		expect(await cache.sync()).toEqual(cleared());
		expect(cache.getChampions()).toEqual(catalog);
		// The next launch, still offline, reads the same catalog.
		const restarted = t.create();
		expect(await restarted.sync(true)).toEqual(cleared());
		expect(restarted.getChampions()).toEqual(catalog);
	});

	it("C3 cleared and online, the loading screen downloads what was deleted", async () => {
		const cache = await synced();
		await cache.clear();
		t.requests = [];
		expect(await cache.sync()).toEqual({ state: "ready", version: t.version });
		expect(t.requests.some(({ url }) => url.pathname === portrait)).toBe(true);
		expect(await files("cdragon", t.version)).toEqual(
			expect.arrayContaining(["champions", "splashes", "tiles"]),
		);
	});

	it("C3 a damaged catalog is deleted too and leaves the state missing", async () => {
		const cache = await synced();
		await writeFile(t.source("current.json"), "{");
		expect(await cache.clear()).toEqual({ state: "missing" });
		expect(cache.getChampions()).toBeNull();
		expect(await readdir(assets())).toEqual([]);
		expect(await cache.size()).toBe(0);
	});

	it("C3 clearing a profile without a cache is a no-op", async () => {
		expect(await t.create().clear()).toEqual({ state: "missing" });
	});

	it("C3 waits for a running sync before deleting anything", async () => {
		const cache = t.create();
		const syncing = cache.sync();
		const clearing = cache.clear();
		expect(await syncing).toEqual({ state: "ready", version: t.version });
		expect(await clearing).toEqual(cleared());
		expect(await readdir(assets())).toEqual(["cdragon"]);
		expect(cache.getStatus()).toEqual(cleared());
	});

	it("C3 waits for the sync lock of another owner", async () => {
		const cache = t.create();
		await cache.sync();
		const owner = join(
			assets(),
			`sync-${process.pid}-00000000-0000-4000-8000-000000000000`,
		);
		await mkdir(owner);
		const clearing = cache.clear();
		try {
			const early = await Promise.race([
				clearing,
				new Promise((resolve) => setTimeout(resolve, 200, "waiting")),
			]);
			expect(early).toBe("waiting");
			expect(await files("cdragon", t.version)).toContain("champions");
		} finally {
			await rm(owner, { recursive: true, force: true });
		}
		expect(await clearing).toEqual(cleared());
		expect(await files("cdragon", t.version)).toEqual([
			"catalog",
			"manifest.json",
		]);
	});
});
