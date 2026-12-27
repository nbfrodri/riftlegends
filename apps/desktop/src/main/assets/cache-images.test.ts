import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createAssetCache } from "./cache";
import { png, response, useCacheFixture } from "./cache-test-kit";
import { serveAsset } from "./protocol";

function gate() {
	let open!: () => void;
	const wait = new Promise<void>((resolve) => {
		open = resolve;
	});
	return { wait, open };
}

function image(folder: string, id: string, bytes = png) {
	return {
		url: `https://static.lolesports.com/${folder}/${id}.png`,
		sha256: createHash("sha256").update(bytes).digest("hex"),
		size: bytes.length,
		mime: "image/png",
	};
}

describe("optional images", () => {
	const t = useCacheFixture();

	it("#2151 reads verified images while downloads wait and refreshes on completion", async () => {
		const { transport } = t;
		const team = { team: "A", ...image("teams", "A") };
		const league = { id: "LCK", ...image("leagues", "LCK") };
		const photo = { player: "mid", ...image("players", "mid") };
		const seed = createAssetCache(t.profile, {
			transport,
			photos: [photo, { ...photo, player: "gone" }],
		});
		await seed.syncTeamLogos([{ ...team, id: team.team }]);
		await seed.syncLeagueLogos([league]);
		await seed.syncPlayerPhotos();

		const started = gate();
		const download = gate();
		let pending = 0;
		t.override = async (url) => {
			if (url.hostname !== "static.lolesports.com") return;
			if (++pending === 3) started.open();
			await download.wait;
			return response(png);
		};
		const cache = createAssetCache(t.profile, {
			transport,
			logos: [team, { team: "B", ...image("teams", "B") }],
			leagueLogos: [league, { id: "LEC", ...image("leagues", "LEC") }],
			photos: [photo, { player: "top", ...image("players", "top") }],
		});
		const logos = gate();
		const photos = gate();
		let notices = 0;
		cache.subscribeTeamLogos(() => {
			if (++notices === 2) logos.open();
		});
		cache.subscribePlayerPhotos(photos.open);
		expect((await cache.sync()).state).toBe("ready");
		await started.wait;
		try {
			const teams = await cache.getTeamLogos();
			expect(Object.keys(teams)).toEqual(["A"]);
			expect(Object.keys(await cache.getLeagueLogos())).toEqual(["LCK"]);
			expect(Object.keys(await cache.getPlayerPhotos())).toEqual(["mid"]);
			expect(notices).toBe(0);
		} finally {
			download.open();
			await Promise.all([logos.wait, photos.wait]);
		}
		expect(Object.keys(await cache.getTeamLogos())).toEqual(["A", "B"]);
		expect(Object.keys(await cache.getLeagueLogos())).toEqual(["LCK", "LEC"]);
		expect(Object.keys(await cache.getPlayerPhotos())).toEqual(["mid", "top"]);
	});

	it("#2151 reuses a pending download on resync and clears after it lands", async () => {
		const league = { id: "LCK", ...image("leagues", "LCK") };
		const cache = createAssetCache(t.profile, {
			transport: t.transport,
			leagueLogos: [league],
		});
		const started = gate();
		const download = gate();
		let requests = 0;
		t.override = async (url) => {
			if (url.href !== league.url) return;
			requests++;
			started.open();
			await download.wait;
			return response(png);
		};
		let notices = 0;
		cache.subscribeTeamLogos(() => notices++);
		await cache.sync();
		await started.wait;
		await cache.sync();
		const clearing = cache.clear();
		download.open();
		expect((await clearing).state).toBe("ready");
		expect(requests).toBe(1);
		expect(notices).toBe(1);
		expect(await cache.getLeagueLogos()).toEqual({});
	});

	it("#2151 changes the image URL when a crest is replaced at the same path", async () => {
		const cache = t.create();
		await cache.syncTeamLogos([{ id: "A", ...image("teams", "A") }]);
		const before = await cache.getTeamLogos();
		const bytes = Buffer.concat([png, Buffer.from("new")]);
		t.override = async () => response(bytes);
		await cache.syncTeamLogos([{ id: "A", ...image("teams", "A", bytes) }]);
		const url = (await cache.getTeamLogos()).A ?? "";
		expect(url).not.toBe(before.A);
		const old = await serveAsset(t.profile, {
			url: before.A ?? "",
			method: "GET",
		});
		expect(old.status).toBe(404);
		const served = await serveAsset(t.profile, { url, method: "GET" });
		expect(Buffer.from(await served.arrayBuffer())).toEqual(bytes);
	});
});
