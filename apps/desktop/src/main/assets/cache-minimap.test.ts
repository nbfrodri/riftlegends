import { readFile, rm, writeFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { png, response, useCacheFixture } from "./cache-test-kit";
import { serveAsset } from "./protocol";

const minimap =
	"/16.23/game/assets/maps/info/map11/2dlevelminimap_base_baron1.png";

const served = (profile: string) =>
	serveAsset(profile, {
		url: "rift-asset://cdragon/map/summoners-rift.png",
		method: "GET",
	});

describe("#876: the Summoner's Rift minimap for the match map", () => {
	const t = useCacheFixture();
	const { create, source } = t;

	it("caches the minimap of the catalog's patch", async () => {
		expect(await create().sync()).toEqual({
			state: "ready",
			version: t.version,
		});
		expect(t.requests.map(({ url }) => url.pathname)).toContain(minimap);
		const image = await served(t.profile);
		expect(image.headers.get("content-type")).toBe("image/png");
		expect(Buffer.from(await image.arrayBuffer())).toEqual(png);
		const manifest = JSON.parse(
			await readFile(source(t.version, "manifest.json"), "utf8"),
		);
		expect(manifest.files["map/summoners-rift.png"]).toBeDefined();
	});

	it("is optional: without it the cache is ready and the map draws its own ground", async () => {
		t.override = async (url) =>
			url.pathname === minimap ? response("", 404) : undefined;
		expect(await create().sync()).toEqual({
			state: "ready",
			version: t.version,
		});
		expect((await served(t.profile)).status).toBe(404);
		// A cache without it still verifies on the next start.
		t.override = undefined;
		t.requests = [];
		expect(await create().sync()).toEqual({
			state: "ready",
			version: t.version,
		});
	});

	it("#1013: a cache installed before the minimap gets it on the next sync, and nothing else", async () => {
		await create().sync();
		// A cache from before #896: same patch, complete art, no minimap.
		const manifestPath = source(t.version, "manifest.json");
		const { minimap: _flag, ...manifest } = JSON.parse(
			await readFile(manifestPath, "utf8"),
		);
		delete manifest.files["map/summoners-rift.png"];
		await writeFile(manifestPath, JSON.stringify(manifest));
		await rm(source(t.version, "map"), { recursive: true });
		t.requests = [];

		expect(await create().sync()).toEqual({
			state: "ready",
			version: t.version,
		});
		const paths = t.requests.map(({ url }) => url.pathname);
		expect(paths).toContain(minimap);
		expect(paths.filter((path) => path.startsWith(`/${t.version}/`))).toEqual([
			minimap,
		]);
		expect((await served(t.profile)).status).toBe(200);
	});

	it("#1013: a patch without the minimap is not asked for again on every start", async () => {
		t.override = async (url) =>
			url.pathname === minimap ? response("", 404) : undefined;
		await create().sync();
		t.requests = [];
		await create().sync();
		expect(t.requests.map(({ url }) => url.pathname)).not.toContain(minimap);
	});

	it("never keeps an error page served instead of the image", async () => {
		t.override = async (url) =>
			url.pathname === minimap ? response("<html>oops</html>") : undefined;
		expect(await create().sync()).toEqual({
			state: "ready",
			version: t.version,
		});
		expect((await served(t.profile)).status).toBe(404);
	});
});
