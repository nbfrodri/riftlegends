import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { hasBackground } from "../../shared/photo-head";
import { createAssetCache } from "./cache";
import { serveAsset } from "./protocol";
import type { AssetTransport } from "./transport";

const png = Buffer.from("89504e470d0a1a0a", "hex");
const jpeg = Buffer.from("ffd8ffe0", "hex");
const webp = Buffer.from("RIFF0000WEBP");
const url = "https://static.lolesports.com/players/portrait.png";
const portrait = "rift-asset://photos/players/portrait.png";
const local = `${portrait}?v=${source("portrait").sha256}`;
let root: string;

function source(player: string, body = png, mime = "image/png") {
	return {
		player,
		url,
		sha256: createHash("sha256").update(body).digest("hex"),
		size: body.length,
		mime,
	};
}

const response = (body: Uint8Array, status = 200) => ({
	status,
	headers: status === 302 ? { location: url } : {},
	body: (async function* () {
		yield body;
	})(),
});

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "rift-player-photos-"));
});

afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});

test("downloads photos once, reads them from disk, and serves only verified files", async () => {
	const transport = vi.fn<AssetTransport>(async () => response(png));
	const cache = createAssetCache(root, {
		transport,
		photos: [source("portrait")],
	});
	expect(transport).not.toHaveBeenCalled();
	await expect(cache.getPlayerPhotos()).resolves.toEqual({});
	await cache.syncPlayerPhotos();
	await expect(
		Promise.all([cache.getPlayerPhotos(), cache.getPlayerPhotos()]),
	).resolves.toEqual([{ portrait: local }, { portrait: local }]);
	expect(transport).toHaveBeenCalledTimes(1);
	await cache.syncPlayerPhotos();
	expect(transport).toHaveBeenCalledTimes(1);

	const get = (url: string) => serveAsset(root, { url, method: "GET" });
	const image = await get(local);
	expect(image.headers.get("content-type")).toBe("image/png");
	expect(new Uint8Array(await image.arrayBuffer())).toEqual(
		new Uint8Array(png),
	);
	await writeFile(join(root, "assets/photos/players/other.png"), png);
	expect((await get("rift-asset://photos/players/other.png")).status).toBe(404);
	await writeFile(join(root, "assets/photos/players/portrait.png"), "tampered");
	expect((await get(local)).status).toBe(404);
});

test.each([
	["PNG", png, "image/png", "png"],
	["JPEG", jpeg, "image/jpeg", "jpg"],
	["WebP", webp, "image/webp", "webp"],
] as const)(
	"accepts %s magic bytes from the Riot CDN",
	async (_, bytes, mime, suffix) => {
		const cache = createAssetCache(root, {
			transport: async () => response(bytes),
			photos: [
				{
					...source("CON", bytes, mime),
					url: "https://lolstatic-a.akamaihd.net/esports-assets/production/player/remote.png",
				},
			],
		});
		await cache.syncPlayerPhotos();
		expect((await cache.getPlayerPhotos()).CON).toMatch(
			new RegExp(
				`^rift-asset://photos/players/con-[a-f0-9]{8}\\.${suffix}\\?v=${source("CON", bytes).sha256}$`,
			),
		);
	},
);

test.each([
	{ url: url.replace("lolesports.com", "lolesports.com.example") },
	{ url: url.replace("lolesports.com", "lolesports.com:443") },
	{ url: url.replace("lolesports.com", "lolesports.com:444") },
	{ url: url.replace("static.", "user@static.") },
	{ url: url.replace("https:", "http:") },
	{ url: url.replace("/players/", "/teams/") },
	{ url: url.replace("/players/", "/wrong/../players/") },
	{ url: url.replace("portrait", "%2fportrait") },
	{ url: url.replace("portrait", "%2e%2eportrait") },
	{ url: `${url}?` },
	{ url: `${url}#` },
	{ url: url.replace(".png", ".svg") },
	{ mime: "image/svg+xml" },
	{ size: 0 },
	{ size: 2 * 1024 * 1024 + 1 },
	{ sha256: "invalid" },
])("rejects unsafe photo metadata before transport %j", async (changes) => {
	const transport = vi.fn<AssetTransport>();
	const cache = createAssetCache(root, {
		transport,
		photos: [{ ...source("portrait"), ...changes }],
	});
	await cache.syncPlayerPhotos();
	await expect(cache.getPlayerPhotos()).resolves.toEqual({});
	expect(transport).not.toHaveBeenCalled();
});

test.each([
	["wrong size", source("portrait", Buffer.concat([png, png])), png, 200],
	[
		"wrong checksum",
		{ ...source("portrait"), sha256: "0".repeat(64) },
		png,
		200,
	],
	["wrong type", source("portrait", jpeg), jpeg, 200],
	[
		"SVG bytes behind a PNG URL",
		source("portrait", Buffer.from("<svg/>")),
		Buffer.from("<svg/>"),
		200,
	],
	["large body", source("portrait"), Buffer.alloc(2 * 1024 * 1024 + 1), 200],
	["redirect", source("portrait"), png, 302],
] as const)("rejects a response with %s", async (_, photo, bytes, status) => {
	const transport = vi.fn<AssetTransport>(async () => response(bytes, status));
	const cache = createAssetCache(root, { transport, photos: [photo] });
	await cache.syncPlayerPhotos();
	await expect(cache.getPlayerPhotos()).resolves.toEqual({});
	expect(transport).toHaveBeenCalled();
	if (status === 302) expect(transport).toHaveBeenCalledTimes(1);
	expect((await serveAsset(root, { url: local, method: "GET" })).status).toBe(
		404,
	);
});

test("accepts a 1 MB photo, which is over the team logo limit", async () => {
	const big = Buffer.concat([png, Buffer.alloc(1024 * 1024 - png.length)]);
	const cache = createAssetCache(root, {
		transport: async () => response(big),
		photos: [source("portrait", big)],
	});
	await cache.syncPlayerPhotos();
	await expect(cache.getPlayerPhotos()).resolves.toEqual({
		portrait: `${portrait}?v=${source("portrait", big).sha256}`,
	});
});

test("sends where the head is with the photo it was measured on", async () => {
	const head = { image: [784, 621], box: [200, 20, 380, 440], end: 610 };
	const transport = vi.fn<AssetTransport>(async () => response(png));
	const photos = [{ ...source("portrait"), head }];
	const cache = createAssetCache(root, { transport, photos });
	await cache.syncPlayerPhotos();
	const framed = `${local}#xywh=200,20,380,440&size=784,621&end=610`;
	await expect(cache.getPlayerPhotos()).resolves.toEqual({ portrait: framed });
	const image = await serveAsset(root, { url: framed, method: "GET" });
	expect(image.status).toBe(200);

	// The snapshot has a new photo and the disk still has the old one.
	const replaced = { ...photos[0], sha256: "a".repeat(64) };
	const later = createAssetCache(root, { transport, photos: [replaced] });
	await expect(later.getPlayerPhotos()).resolves.toEqual({ portrait: local });
});

describe("a photo of Wikimedia Commons", () => {
	const name = "Someone_at_a_final_%28cropped%29.jpg";
	const commons = `https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/${name}/960px-${name}`;
	const credit = {
		author: "Someone",
		licence: "CC BY-SA 3.0",
		licenceUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
		page: `https://commons.wikimedia.org/wiki/File:${name}`,
	};
	const head = { image: [960, 640], box: [200, 20, 380, 440], end: 640 };
	const photo = {
		...source("portrait", jpeg, "image/jpeg"),
		name: "Portrait",
		url: commons,
		head,
	};

	test("downloads with a user agent and says it has a background", async () => {
		const transport = vi.fn<AssetTransport>(async () => response(jpeg));
		const photos = [{ ...photo, credit }];
		const cache = createAssetCache(root, { transport, photos });
		await cache.syncPlayerPhotos();
		expect(transport.mock.calls[0]?.[0].href).toBe(commons);
		expect(transport.mock.calls[0]?.[1]["User-Agent"]).toBeTruthy();
		const { portrait: shown = "" } = await cache.getPlayerPhotos();
		expect(hasBackground(shown)).toBe(true);
	});

	test("is not used without its author and its licence", async () => {
		const transport = vi.fn<AssetTransport>(async () => response(jpeg));
		const cache = createAssetCache(root, { transport, photos: [photo] });
		await cache.syncPlayerPhotos();
		expect(transport).not.toHaveBeenCalled();
	});
});
