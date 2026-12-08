import { readFile, rm, writeFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
	ahriData,
	championData,
	jpeg,
	networkError,
	png,
	response,
	ultimate,
	useCacheFixture,
} from "./cache-test-kit";
import { serveAsset } from "./protocol";

const ahriTile =
	"/lol-game-data/assets/ASSETS/Characters/Ahri/Skins/Base/Images/ahri_splash_tile_0.jpg";
const ahriSplash =
	"/lol-game-data/assets/ASSETS/Characters/Ahri/Skins/Base/Images/ahri_splash_centered_0.jpg";

const served = async (profile: string, path: string) =>
	serveAsset(profile, { url: `rift-asset://cdragon/${path}`, method: "GET" });

describe("#1183: each champion's real ultimate icon", () => {
	const t = useCacheFixture();
	const { create, source } = t;

	it("caches the R icon named by the champion's game data, from the same file as the tile", async () => {
		expect(await create().sync()).toEqual({
			state: "ready",
			version: t.version,
		});
		const paths = t.requests.map(({ url }) => url.pathname);
		expect(paths).toContain(ultimate);
		expect(paths.filter((path) => path === championData)).toHaveLength(1);
		const image = await served(t.profile, "ults/Ahri.png");
		expect(image.status).toBe(200);
		expect(image.headers.get("content-type")).toBe("image/png");
		expect(Buffer.from(await image.arrayBuffer())).toEqual(png);
		const manifest = JSON.parse(
			await readFile(source(t.version, "manifest.json"), "utf8"),
		);
		expect(manifest.ults).toBe(true);
		expect(manifest.files["ults/Ahri.png"]).toBeDefined();
	});

	it.each([
		["no spells", JSON.stringify({ id: 103, skins: [] })],
		[
			"an R of another folder",
			ahriData(
				ahriTile,
				ahriSplash,
				"/lol-game-data/assets/ASSETS/Characters/Lux/HUD/Icons2D/Lux_R.png",
			),
		],
		["an unexpected path", ahriData(ahriTile, ahriSplash, "/x.png")],
		["a path that is not text", ahriData(ahriTile, ahriSplash, 7)],
		[
			"a path that climbs out",
			ahriData(
				ahriTile,
				ahriSplash,
				"/lol-game-data/assets/ASSETS/Characters/Ahri/HUD/../../x.png",
			),
		],
	])(
		"leaves the champion without one when its data has %s",
		async (_problem, data) => {
			t.override = async (url) =>
				url.pathname === championData ? response(data) : undefined;
			const asked = () => t.requests.map(({ url }) => url.pathname);
			expect(await create().sync()).toEqual({
				state: "ready",
				version: t.version,
			});
			expect(asked().filter((path) => path.includes("/hud/"))).toEqual([]);
			expect((await served(t.profile, "ults/Ahri.png")).status).toBe(404);
		},
	);

	it("keeps the cache when the icon is missing or is not a PNG", async () => {
		t.override = async (url) =>
			url.pathname === ultimate ? response(jpeg) : undefined;
		expect(await create().sync()).toEqual({
			state: "ready",
			version: t.version,
		});
		expect((await served(t.profile, "ults/Ahri.png")).status).toBe(404);
		expect((await served(t.profile, "tiles/Ahri.jpg")).status).toBe(200);
	});

	it("a cache from before ultimate icons gets them on the next sync, and nothing else", async () => {
		await create().sync();
		const manifestPath = source(t.version, "manifest.json");
		const { ults: _flag, ...manifest } = JSON.parse(
			await readFile(manifestPath, "utf8"),
		);
		delete manifest.files["ults/Ahri.png"];
		await rm(source(t.version, "ults"), { recursive: true });
		await writeFile(manifestPath, JSON.stringify(manifest));

		// Offline it still opens, and is not held at the loading screen.
		t.override = async () => {
			throw networkError("ENETUNREACH");
		};
		expect(await create().sync(true)).toEqual({
			state: "ready",
			version: t.version,
		});

		t.override = undefined;
		t.requests = [];
		expect(await create().sync()).toEqual({
			state: "ready",
			version: t.version,
		});
		const paths = t.requests.map(({ url }) => url.pathname);
		expect(paths).toContain(ultimate);
		expect(paths.some((path) => path.endsWith("/portrait"))).toBe(false);
		expect(paths.filter((path) => path.endsWith(".jpg"))).toEqual([]);
		expect((await served(t.profile, "ults/Ahri.png")).status).toBe(200);
	});
});
