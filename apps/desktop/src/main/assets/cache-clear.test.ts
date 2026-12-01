import { chmod, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { useCacheFixture } from "./cache-test-kit";

// Plan 32, C2 and C3: what the cache takes on disk, and clearing it.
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

	it("C3 clearing deletes the cache and leaves the state missing", async () => {
		const cache = t.create();
		expect(await cache.sync()).toEqual({ state: "ready", version: t.version });
		expect(cache.getChampions()).not.toBeNull();

		expect(await cache.clear()).toEqual({ state: "missing" });
		expect(cache.getStatus()).toEqual({ state: "missing" });
		expect(cache.getChampions()).toBeNull();
		expect(await readdir(assets())).toEqual([]);
		expect(await cache.size()).toBe(0);

		// The loading screen downloads it again.
		t.requests = [];
		expect(await cache.sync()).toEqual({ state: "ready", version: t.version });
		expect(t.requests.length).toBeGreaterThan(0);
	});

	it("C3 clearing a profile without a cache is a no-op", async () => {
		expect(await t.create().clear()).toEqual({ state: "missing" });
	});

	it("C3 waits for a running sync before deleting anything", async () => {
		const cache = t.create();
		const syncing = cache.sync();
		const clearing = cache.clear();
		expect(await syncing).toEqual({ state: "ready", version: t.version });
		expect(await clearing).toEqual({ state: "missing" });
		expect(await readdir(assets())).toEqual([]);
		expect(cache.getStatus()).toEqual({ state: "missing" });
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
			expect(await readdir(assets())).toContain("cdragon");
		} finally {
			await rm(owner, { recursive: true, force: true });
		}
		expect(await clearing).toEqual({ state: "missing" });
		expect(await readdir(assets())).toEqual([]);
	});
});
