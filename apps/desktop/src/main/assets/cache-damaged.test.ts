import { readFile, rm, writeFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { createAssetCache } from "./cache";
import {
	championData,
	networkError,
	response,
	splash,
	tile,
	ultimate,
	useCacheFixture,
	versions,
} from "./cache-test-kit";
import { minimapFiles } from "./catalog";

describe("optional catalog file recovery", () => {
	const t = useCacheFixture();
	const files = [
		["tiles/Ahri.jpg", tile],
		["splashes/Ahri.jpg", splash],
		["ults/Ahri.png", ultimate],
		["map/summoners-rift.png", minimapFiles("16.23")[0]?.file.url.pathname],
	] as const;
	const create = () =>
		createAssetCache(t.profile, { transport: t.transport, sounds: [] });

	for (const [path, remote] of files) {
		it.each(["damaged", "missing"])(
			`offline, a %s ${path} leaves the cache ready and incomplete; online, only it is downloaded again`,
			async (damage) => {
				await create().sync();
				const local = t.source(t.version, path);
				const original = await readFile(local);
				if (damage === "missing") await rm(local);
				else await writeFile(local, "damaged");
				t.override = async () => {
					throw networkError("ENETUNREACH");
				};
				const cache = create();
				expect(await cache.sync(true)).toEqual({
					state: "ready",
					version: t.version,
					incomplete: true,
				});
				expect(cache.getChampions()?.length).toBeGreaterThan(0);
				t.override = undefined;
				t.requests = [];
				expect(await cache.sync()).toEqual({
					state: "ready",
					version: t.version,
				});
				expect(
					t.requests
						.map(({ url }) => url.pathname)
						.filter((p) => p !== versions && p !== championData),
				).toEqual([remote]);
				expect(await readFile(local)).toEqual(original);
			},
		);
	}

	it("online, a damaged tile the server no longer has is dropped and the sync ends ready", async () => {
		await create().sync();
		await writeFile(t.source(t.version, "tiles/Ahri.jpg"), "damaged");
		t.override = async (url) =>
			url.pathname === tile ? response("", 404) : undefined;
		expect(await create().sync()).toEqual({
			state: "ready",
			version: t.version,
		});
		t.override = async () => {
			throw networkError("ENETUNREACH");
		};
		expect(await create().sync(true)).toEqual({
			state: "ready",
			version: t.version,
		});
	});

	it.each([
		["tile", tile],
		["champion data", championData],
	])(
		"online, a damaged tile whose %s the server answers with 500 stays listed and is retried",
		async (_name, failing) => {
			await create().sync();
			const local = t.source(t.version, "tiles/Ahri.jpg");
			const original = await readFile(local);
			await writeFile(local, "damaged");
			t.override = async (url) =>
				url.pathname === failing ? response("", 500) : undefined;
			expect(await create().sync()).toMatchObject({ state: "error" });
			t.override = undefined;
			t.requests = [];
			expect(await create().sync()).toEqual({
				state: "ready",
				version: t.version,
			});
			expect(t.requests.map(({ url }) => url.pathname)).toContain(tile);
			expect(await readFile(local)).toEqual(original);
		},
	);
});
