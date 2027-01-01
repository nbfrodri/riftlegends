import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createAssetCache } from "./cache";
import { syncPlayerPhotos } from "./photos";
import type { AssetTransport } from "./transport";

// #2220: Wikimedia Commons refuses (429) whoever asks for photos in a row. The
// time of these tests is `now`: it only goes on when the code waits.

const jpeg = Buffer.from("ffd8ffe0", "hex");
const metadata = {
	sha256: createHash("sha256").update(jpeg).digest("hex"),
	size: jpeg.length,
	mime: "image/jpeg",
};
const commons = (id: string) => ({
	...{ id, ...metadata },
	url: `https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/${id}.jpg/330px-${id}.jpg`,
});
const riot = (id: string) => ({
	...{ id, ...metadata },
	url: `https://static.lolesports.com/players/${id}.jpg`,
});
const answer = (status = 200, headers: Record<string, string> = {}) => ({
	...{ status, headers },
	body: (async function* () {
		yield jpeg;
	})(),
});

let root: string;
let now: number;
/** Every request, as «second host/photo». */
let asked: string[];
const wait = async (ms: number) => {
	now += ms;
};

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "rift-paced-photos-"));
	now = 0;
	asked = [];
});
afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});

const server =
	(commonsAnswer: () => ReturnType<typeof answer>): AssetTransport =>
	async (url) => {
		const photo = url.pathname.split("/").at(-1)?.replace("330px-", "");
		asked.push(`${now / 1000} ${photo}`);
		return url.hostname === "upload.wikimedia.org" ? commonsAnswer() : answer();
	};

test("photos of Commons go last, with a gap between them, and the others without one", async () => {
	const result = await syncPlayerPhotos(
		root,
		[commons("c1"), riot("r1"), commons("c2"), riot("r2"), commons("c3")],
		server(() => answer()),
		{ wait },
	);
	expect(result.failed).toEqual([]);
	expect(asked).toEqual([
		"0 r1.jpg",
		"0 r2.jpg",
		"0 c1.jpg",
		"3 c2.jpg",
		"6 c3.jpg",
	]);
});

test("a refused photo is asked for again when the server says", async () => {
	const retries = ["10", "1", undefined];
	const result = await syncPlayerPhotos(
		root,
		[commons("c1"), commons("c2")],
		server(() => {
			if (!retries.length) return answer();
			const retry = retries.shift();
			return answer(429, retry ? { "retry-after": retry } : {});
		}),
		{ wait },
	);
	expect(result.failed).toEqual([]);
	// Never sooner than the gap, whatever it says.
	expect(asked).toEqual([
		"0 c1.jpg",
		"10 c1.jpg",
		"13 c1.jpg",
		"23 c1.jpg",
		"26 c2.jpg",
	]);
});

test.each([
	["that always refuses", "1", 5],
	["that asks for an hour", "3600", 1],
])(
	"a server %s is left alone until the next start",
	async (_, retry, times) => {
		const result = await syncPlayerPhotos(
			root,
			[riot("r1"), commons("c1"), commons("c2")],
			server(() => answer(429, { "retry-after": retry })),
			{ wait },
		);
		expect(result.failed).toEqual(["c1", "c2"]);
		expect(asked).toHaveLength(1 + times);
	},
);

test("the others are there before those of Commons, and clearing the cache does not wait for them", async () => {
	const credit = {
		author: "Someone",
		licence: "CC BY 2.0",
		licenceUrl: "https://creativecommons.org/licenses/by/2.0/",
		page: "https://commons.wikimedia.org/wiki/File:c1.jpg",
	};
	const { id: _r, ...r1 } = riot("r1");
	const { id: _c, ...c1 } = commons("c1");
	const cache = createAssetCache(root, {
		transport: server(() => answer(429, { "retry-after": "50" })),
		photos: [
			{ player: "r1", ...r1 },
			{
				...{ player: "c1", name: "c1", ...c1, credit },
				head: { image: [100, 80], box: [10, 10, 40, 60], end: 80 },
			},
		],
	});
	const landed = new Promise<void>((resolve) => {
		cache.subscribePlayerPhotos(resolve);
	});
	const syncing = cache.syncPlayerPhotos();
	await landed;
	expect(Object.keys(await cache.getPlayerPhotos())).toEqual(["r1"]);
	await cache.clear();
	await syncing;
	expect(asked.filter((one) => one.endsWith("c1.jpg")).length).toBeLessThan(2);
});
