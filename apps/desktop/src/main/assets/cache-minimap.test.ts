import { readFile, rm, writeFile } from "node:fs/promises";
import type { AssetProgress } from "@rift-legends/contracts";
import { describe, expect, it, vi } from "vitest";
import { networkError, png, response, useCacheFixture } from "./cache-test-kit";
import { decodePng, encodePng } from "./png";
import { serveAsset } from "./protocol";
import { activeCatalog } from "./store";

const upstream = "/16.23/game/assets/maps/info/map11";
const minimap = `${upstream}/2dlevelminimap_base_baron1.png`;
const elements = ["cloud", "hextech", "infernal", "mountain", "ocean"];
const variants = elements.map(
	(element) => `${upstream}/2dlevelminimap_${element}_baron1.png`,
);
const minimaps = [minimap, ...variants];

const served = (profile: string, name = "summoners-rift") =>
	serveAsset(profile, {
		url: `rift-asset://cdragon/map/${name}.png`,
		method: "GET",
	});

/** An 8×8 image the codec reads: a square of art inside a transparent ring. */
const art = encodePng({
	width: 8,
	height: 8,
	data: new Uint8Array(8 * 8 * 4).map((_, i) => {
		const pixel = i >> 2;
		const [x, y] = [pixel % 8, pixel >> 3];
		const inside = x > 1 && x < 6 && y > 1 && y < 6;
		return i % 4 === 3 ? (inside ? 255 : 0) : inside ? 160 : 1;
	}),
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
		// #1310: an image the codec cannot read is kept as it was downloaded.
		expect(Buffer.from(await image.arrayBuffer())).toEqual(png);
		const manifest = JSON.parse(
			await readFile(source(t.version, "manifest.json"), "utf8"),
		);
		expect(manifest.files["map/summoners-rift.png"]).toBeDefined();
	});

	it("#1310: caches the minimap and the elemental rifts twice as large", async () => {
		t.override = async (url) =>
			minimaps.includes(url.pathname) ? response(art) : undefined;
		await create().sync();
		const paths = t.requests.map(({ url }) => url.pathname);
		for (const path of minimaps) expect(paths).toContain(path);
		for (const name of [
			"summoners-rift",
			...elements.map((element) => `summoners-rift-${element}`),
		]) {
			const image = await served(t.profile, name);
			expect(image.status).toBe(200);
			const decoded = decodePng(Buffer.from(await image.arrayBuffer()), 4096);
			expect([decoded.width, decoded.height]).toEqual([16, 16]);
		}
		// The download itself is not kept next to the result.
		await expect(
			readFile(source(t.version, "upstream", "map", "summoners-rift.png")),
		).rejects.toThrow();
	});

	it("#1310: an image larger than the minimap is kept as downloaded, not enlarged", async () => {
		// 600×600, more than the 512×512 minimap: a wrong or unexpected file.
		const large = encodePng({
			width: 600,
			height: 600,
			data: new Uint8Array(600 * 600 * 4).fill(200),
		});
		const calls: number[] = [];
		t.upscale = async (bytes) => {
			calls.push(bytes.length);
			return bytes;
		};
		t.override = async (url) =>
			url.pathname === minimap ? response(large) : undefined;
		await create().sync();
		expect(calls).toEqual([]);
		const image = await served(t.profile);
		expect(Buffer.from(await image.arrayBuffer())).toEqual(large);
	});

	it("#1310: an enlarged image over the size limit is not cached: the download is kept", async () => {
		t.upscale = async () => Buffer.alloc(5 * 1024 * 1024, 1);
		t.override = async (url) =>
			url.pathname === minimap ? response(art) : undefined;
		await create().sync();
		const image = await served(t.profile);
		expect(Buffer.from(await image.arrayBuffer())).toEqual(art);
	});

	/** The art with bytes changed, as a damaged or unexpected download. */
	const patched = (at: number, bytes: number[]) => {
		const out = Buffer.from(art);
		out.set(bytes, at);
		return out;
	};
	it.each([
		["truncated", art.subarray(0, art.length - 10)],
		["corrupt", patched(art.length - 20, [0xde, 0xad, 0xbe, 0xef])],
		["with data after its end", Buffer.concat([art, Buffer.from("extra")])],
		["of zero size", patched(16, [0, 0, 0, 0, 0, 0, 0, 0])],
		["in a format the codec does not read (16-bit)", patched(24, [16])],
	])(
		"#1310: a download %s is kept as it is, and the reason is logged",
		async (_what, bad) => {
			const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
			t.override = async (url) =>
				url.pathname === minimap ? response(bad) : undefined;
			await create().sync();
			const image = await served(t.profile);
			expect(Buffer.from(await image.arrayBuffer())).toEqual(bad);
			expect(warn).toHaveBeenCalledWith(
				expect.stringMatching(
					/^Minimap map\/summoners-rift\.png kept as downloaded: ./,
				),
			);
			warn.mockRestore();
		},
	);

	it("#1310: a failed upscale logs its reason and keeps the download", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		t.upscale = async () => {
			throw new Error("Minimap upscale timed out");
		};
		t.override = async (url) =>
			url.pathname === minimap ? response(art) : undefined;
		await create().sync();
		const image = await served(t.profile);
		expect(Buffer.from(await image.arrayBuffer())).toEqual(art);
		expect(warn).toHaveBeenCalledWith(
			"Minimap map/summoners-rift.png kept as downloaded: Minimap upscale timed out",
		);
		warn.mockRestore();
	});

	it("#1310: the loading bar counts each minimap's upscale", async () => {
		const seen: AssetProgress[] = [];
		const during: AssetProgress[] = [];
		t.upscale = async (bytes) => {
			const last = seen.at(-1);
			if (last) during.push(last);
			return bytes;
		};
		t.override = async (url) =>
			minimaps.includes(url.pathname) ? response(art) : undefined;
		const cache = create();
		cache.subscribe((progress) => seen.push(progress));
		await cache.sync();
		// While the six minimaps are enlarged the bar is not full: one step each.
		expect(during.map(({ completed, total }) => total - completed)).toEqual([
			6, 5, 4, 3, 2, 1,
		]);
		expect(seen.at(-1)?.completed).toBe(seen.at(-1)?.total);
	});

	it("is optional: without it the cache is ready and the map draws its own ground", async () => {
		t.override = async (url) =>
			url.pathname === minimap ? response("", 404) : undefined;
		expect(await create().sync()).toEqual({
			state: "ready",
			version: t.version,
		});
		expect((await served(t.profile)).status).toBe(404);
		// #1310: each elemental rift is optional on its own.
		expect((await served(t.profile, "summoners-rift-ocean")).status).toBe(200);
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
		for (const path of Object.keys(manifest.files))
			if (path.startsWith("map/")) delete manifest.files[path];
		await writeFile(manifestPath, JSON.stringify(manifest));
		await rm(source(t.version, "map"), { recursive: true });
		t.requests = [];

		expect(await create().sync()).toEqual({
			state: "ready",
			version: t.version,
		});
		const paths = t.requests.map(({ url }) => url.pathname);
		expect(paths.filter((path) => path.startsWith(`/${t.version}/`))).toEqual(
			minimaps,
		);
		expect((await served(t.profile)).status).toBe(200);
	});

	it("#1310: a cache with the minimap as downloaded gets it again, enlarged, with the elemental rifts", async () => {
		await create().sync();
		// A cache from before #1310: `minimap: true`, the image as downloaded.
		const manifestPath = source(t.version, "manifest.json");
		const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
		for (const element of elements)
			delete manifest.files[`map/summoners-rift-${element}.png`];
		await writeFile(
			manifestPath,
			JSON.stringify({ ...manifest, minimap: true }),
		);
		t.override = async (url) =>
			minimaps.includes(url.pathname) ? response(art) : undefined;
		t.requests = [];

		await create().sync();
		const paths = t.requests.map(({ url }) => url.pathname);
		expect(paths.filter((path) => path.startsWith(`/${t.version}/`))).toEqual(
			minimaps,
		);
		const image = await served(t.profile);
		expect(decodePng(Buffer.from(await image.arrayBuffer()), 4096).width).toBe(
			16,
		);
		t.requests = [];
		await create().sync();
		expect(t.requests.map(({ url }) => url.pathname)).not.toContain(minimap);
	});

	it("#1310: losing the network halfway through the minimaps keeps the cache valid", async () => {
		await create().sync();
		const manifestPath = source(t.version, "manifest.json");
		const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
		await writeFile(
			manifestPath,
			JSON.stringify({ ...manifest, minimap: true }),
		);
		// The base and the first rift are enlarged over the old files; the
		// network goes at the second rift.
		t.override = async (url) => {
			if (url.pathname === variants[1]) throw networkError("ENETUNREACH");
			return minimaps.includes(url.pathname) ? response(art) : undefined;
		};
		await create()
			.sync()
			.catch(() => undefined);
		const active = await activeCatalog(source());
		expect(active?.version).toBe(t.version);
		expect(active?.minimap).toBe(false);

		// Back online, the next start finishes them.
		t.override = async (url) =>
			minimaps.includes(url.pathname) ? response(art) : undefined;
		await create().sync();
		expect((await activeCatalog(source()))?.minimap).toBe(true);
		const image = await served(t.profile, "summoners-rift-ocean");
		expect(decodePng(Buffer.from(await image.arrayBuffer()), 4096).width).toBe(
			16,
		);
	});

	it("#1013: a patch without the minimap is not asked for again on every start", async () => {
		t.override = async (url) =>
			minimaps.includes(url.pathname) ? response("", 404) : undefined;
		await create().sync();
		t.requests = [];
		await create().sync();
		const paths = t.requests.map(({ url }) => url.pathname);
		for (const path of minimaps) expect(paths).not.toContain(path);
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
