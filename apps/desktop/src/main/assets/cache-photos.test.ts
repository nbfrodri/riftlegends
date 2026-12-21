import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createAssetCache } from "./cache";
import { png, response, useCacheFixture } from "./cache-test-kit";
import { serveAsset } from "./protocol";

describe("main asset cache photos", () => {
	const t = useCacheFixture();
	const { transport } = t;

	it("verifies staff separately, keeps good photos and clears both caches", async () => {
		const url =
			"https://static.wikia.nocookie.net/lolesports_gamepedia_en/images/8/8b/Star.png";
		const staff = {
			staff: "mid",
			url,
			sha256: createHash("sha256").update(png).digest("hex"),
			size: png.length,
			mime: "image/png",
		};
		const player = Buffer.concat([png, Buffer.from("player")]);
		const playerUrl = "https://static.lolesports.com/players/MID.png";
		t.override = async (request) =>
			request.href === playerUrl ? response(player) : undefined;
		const cache = createAssetCache(t.profile, {
			transport,
			photos: [
				{
					player: "mid",
					url: playerUrl,
					sha256: createHash("sha256").update(player).digest("hex"),
					size: player.length,
					mime: "image/png",
				},
			],
			staffPhotos: [
				{ ...staff, staff: "badHash", sha256: "0".repeat(64) },
				{ ...staff, staff: "badSize", size: 1 },
				{ ...staff, staff: "badType", mime: "image/jpeg" },
				{ ...staff, staff: "duplicate" },
				{ ...staff, staff: "duplicate" },
				{ ...staff, staff: "wrongHost", url: playerUrl },
				staff,
			],
		});
		expect(await cache.sync()).toEqual({ state: "ready", version: t.version });
		const local = "rift-asset://staff-photos/staff/mid.png";
		const get = (url: string) => serveAsset(t.profile, { url, method: "GET" });
		expect(await cache.getStaffPhotos()).toEqual({ mid: local });
		expect(await cache.getPlayerPhotos()).toEqual({
			mid: "rift-asset://photos/players/mid.png",
		});
		expect(Buffer.from(await (await get(local)).arrayBuffer())).toEqual(png);
		expect((await get("rift-asset://photos/staff/mid.png")).status).toBe(404);
		expect(t.requests.filter((r) => r.url.href === playerUrl)).toHaveLength(1);
		await cache.clear();
		expect((await get(local)).status).toBe(404);
		expect(await cache.getStaffPhotos()).toEqual({});
	});

	it("A3 downloads player photos after the cache is ready and tells subscribers", async () => {
		const photo = Buffer.concat([png, Buffer.from("verified player photo")]);
		const url = "https://static.lolesports.com/players/MID.png";
		t.override = async (request) =>
			request.href === url ? response(photo) : undefined;
		const cache = createAssetCache(t.profile, {
			transport,
			photos: [
				{
					player: "mid",
					url,
					sha256: createHash("sha256").update(photo).digest("hex"),
					size: photo.length,
					mime: "image/png",
				},
			],
		});
		const changed = vi.fn();
		cache.subscribePlayerPhotos(changed);
		expect(await cache.getPlayerPhotos()).toEqual({});
		expect(await cache.sync()).toEqual({ state: "ready", version: t.version });
		expect(await cache.getPlayerPhotos()).toEqual({
			mid: "rift-asset://photos/players/mid.png",
		});
		expect(changed).toHaveBeenCalledTimes(1);
	});
});
