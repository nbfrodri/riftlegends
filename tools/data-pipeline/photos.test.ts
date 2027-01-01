import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { encodePng } from "../../apps/desktop/src/main/assets/png.ts";
import {
	type PhotoHead,
	realPhotosSchema,
} from "../../packages/contracts/draft/real-photos.ts";
import { cacheFile, StaleCache } from "./client.ts";
import fixture from "./fixtures/lolesports/player-photos.json";
import { teamsUrl } from "./logos.ts";
import { headVersion } from "./photo-head.ts";
import { correctedHeads } from "./photo-heads.ts";
import { writePhotos } from "./photos.ts";

const retrievedAt = "2026-11-22T13:36:54.780Z";
const png = Buffer.from("89504e470d0a1a0a", "hex");
const jpeg = Buffer.from("ffd8ffe0", "hex");
const aurora = "https://static.lolesports.com/players/aurora.png";
const zenith =
	"https://lolstatic-a.akamaihd.net/esports-assets/production/player/zenith.jpg";
let root: string;

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "rift-player-photo-pipeline-"));
	await writeFile(
		cacheFile(root, teamsUrl),
		JSON.stringify({ retrievedAt, body: fixture }),
	);
	await writeFile(
		join(root, "past-titles.json"),
		JSON.stringify({ titles: [] }),
	);
	await writeFile(
		join(root, "teams.json"),
		JSON.stringify([{ id: "Team Liquid", name: "Team Liquid", league: "LCS" }]),
	);
	await writeFile(
		join(root, "players.json"),
		JSON.stringify(
			[
				["z", "aUrOrA"],
				["a", "Zenith"],
				["missing", "NoImage"],
				["ambiguous", "Dupe"],
				["placeholder", "Default"],
				["unsafe", "Unsafe"],
			].map(([id, handle]) => ({
				id,
				team: "Team Liquid",
				role: "mid",
				handle,
			})),
		),
	);
});

afterEach(async () => {
	vi.restoreAllMocks();
	await rm(root, { recursive: true, force: true });
});

test("uses cached getTeams, team and case-insensitive handle, writing only sorted image metadata", async () => {
	const fetcher = vi.fn<typeof fetch>(async (url) => {
		if (url === aurora) return new Response(png);
		if (url === zenith) return new Response(jpeg);
		throw new Error(`Unexpected download: ${url}`);
	});
	const options = {
		cacheDir: root,
		outputDir: root,
		fetch: fetcher,
		sleep: async () => {},
		maxAttempts: 1,
	};
	const result = await writePhotos(options);
	expect(result.photos).toBe(2);
	expect(result.unmatched).toEqual([
		{ player: "ambiguous", reason: "ambiguous handle" },
		{ player: "missing", reason: "no usable photo URL" },
		{ player: "placeholder", reason: "no usable photo URL" },
		{ player: "unsafe", reason: "no usable photo URL" },
	]);
	expect(
		fetcher.mock.calls.map(([url, init]) => [url, init?.redirect]),
	).toEqual([
		[zenith, "error"],
		[aurora, "error"],
	]);
	const file = join(root, "photos.json");
	const metadata = (
		player: string,
		url: string,
		bytes: Buffer,
		mime: string,
	) => ({
		player,
		url,
		sha256: createHash("sha256").update(bytes).digest("hex"),
		size: bytes.length,
		mime,
	});
	const text = await readFile(file, "utf8");
	expect(JSON.parse(text)).toMatchObject({
		provenance: { source: "lolesports.com", endpoint: teamsUrl, retrievedAt },
		photos: [
			metadata("a", zenith, jpeg, "image/jpeg"),
			metadata("z", aurora, png, "image/png"),
		],
	});
	fetcher.mockClear();
	await writePhotos({ ...options, offline: true });
	expect(fetcher).not.toHaveBeenCalled();
	expect(await readFile(file, "utf8")).toBe(text);
});

const folder = "https://static.lolesports.com/players/";
const body = (teams: unknown[]) => ({ data: { teams } });
const apiTeam = (
	slug: string,
	name: string,
	code: string,
	players: string[],
) => ({
	slug,
	name,
	code,
	status: "active",
	homeLeague: { name: "LCS" },
	players: players.map((summonerName) => ({
		summonerName,
		image: `${folder}${summonerName.replace(/\W/g, "")}.png`,
	})),
});

async function run(
	api: unknown[],
	roster: [team: string, handle: string][],
	download: (url: string) => Response = () => new Response(png),
) {
	await writeFile(
		cacheFile(root, teamsUrl),
		JSON.stringify({ retrievedAt, body: body(api) }),
	);
	await writeFile(
		join(root, "teams.json"),
		JSON.stringify([
			{ id: "One", name: "One", short: "ONE", league: "LCS" },
			{ id: "Two", name: "Two", short: "TWO", league: "LCS" },
		]),
	);
	await writeFile(
		join(root, "players.json"),
		JSON.stringify(
			roster.map(([team, handle]) => ({
				id: `${team}-${handle}`,
				team,
				role: "mid",
				handle,
			})),
		),
	);
	return writePhotos({
		cacheDir: root,
		outputDir: root,
		fetch: vi.fn<typeof fetch>(async (url) => download(String(url))),
		sleep: async () => {},
		maxAttempts: 1,
	});
}

test("ignores case, diacritics and edge spaces in handles", async () => {
	const result = await run(
		[apiTeam("one", "One", "ONE", ["Zénith", "Loki "])],
		[
			["One", "zenith"],
			["One", "LOKI"],
		],
	);
	expect(result.photos).toBe(2);
});

test("matches a moved player only when the handle is unique in the league", async () => {
	const api = [
		apiTeam("one", "One", "ONE", ["Other"]),
		apiTeam("two", "Two", "TWO", ["Angel"]),
	];
	const moved = await run(api, [
		["One", "Other"],
		["One", "Angel"],
	]);
	expect(moved.photos).toBe(2);
	const twice = await run(
		[...api, apiTeam("three", "Three", "THR", ["Angel"])],
		[["One", "Angel"]],
	);
	expect(twice.photos).toBe(0);
	const alsoInSnapshot = await run(api, [
		["One", "Angel"],
		["Two", "Angel"],
	]);
	expect(alsoInSnapshot.photos).toBe(1);
});

test("accepts a 1 MB photo and rejects one over 2 MB", async () => {
	const big = (size: number) => () =>
		new Response(Buffer.concat([png, Buffer.alloc(size - png.length)]));
	const api = [apiTeam("one", "One", "ONE", ["Big"])];
	expect((await run(api, [["One", "Big"]], big(1024 * 1024))).photos).toBe(1);
	const rejected = await run(
		[apiTeam("one", "One", "ONE", ["Huge"])],
		[["One", "Huge"]],
		big(2 * 1024 * 1024 + 1),
	);
	expect(rejected.photos).toBe(0);
	expect(rejected.unmatched).toEqual([
		{ player: "One-Huge", reason: "Image is too large" },
	]);
});

/** A square head on a neck and shoulders. */
function portrait() {
	const [width, height] = [100, 80];
	const data = new Uint8Array(width * height * 4);
	const fill = (left: number, top: number, right: number, bottom: number) => {
		for (let y = top; y < bottom; y++)
			data.fill(255, (y * width + left) * 4, (y * width + right) * 4);
	};
	fill(35, 10, 65, 45);
	fill(42, 45, 58, 55);
	fill(10, 55, 90, 80);
	return new Uint8Array(encodePng({ width, height, data }));
}
test("a photo that two of past finals share is of nobody", async () => {
	const squad = ["Old", "Older"].map((id) => [id, id, "mid", 5]);
	await writeFile(
		join(root, "past-titles.json"),
		JSON.stringify({
			titles: [
				{
					...{ year: 2013, event: "league", name: "NA LCS 2013 Spring" },
					champion: { name: "Gone", id: "Gone", squad },
					places: [["Gone", "Gone", 1]],
				},
			],
		}),
	);
	const gone = apiTeam("gone", "Gone", "GON", ["Old", "Older"]);
	expect(await run([one, gone], [["One", "Ace"]])).toMatchObject({
		photos: 1,
		past: 0,
	});
});

test("adds who played a final, and only once who is also a player (#2220)", async () => {
	const squad = ["One-Ace", "Old"].map((id) => [id, id, "mid", 5]);
	await writeFile(
		join(root, "past-titles.json"),
		JSON.stringify({
			titles: [
				{
					...{ year: 2013, event: "league", name: "NA LCS 2013 Spring" },
					champion: { name: "Gone", id: "Gone", squad },
					places: [["Gone", "Gone", 1]],
				},
			],
		}),
	);
	const gone = { ...apiTeam("gone", "Gone", "GON", ["Old", "One-Ace"]) };
	const result = await run([one, gone], [["One", "Ace"]], (url) =>
		url.includes("Old") ? new Response(portrait()) : new Response(png),
	);
	expect(result).toMatchObject({ photos: 2, players: 1, past: 1 });
	expect(
		(await readPhotos()).map(({ player }: { player: string }) => player),
	).toEqual(["Old", "One-Ace"]);
});

const one = apiTeam("one", "One", "ONE", ["Ace"]);
const readPhotos = async () =>
	JSON.parse(await readFile(join(root, "photos.json"), "utf8")).photos;

test("measures where the head is on the bytes it signs (#2066)", async () => {
	const result = await run(
		[one],
		[["One", "Ace"]],
		() => new Response(portrait()),
	);
	expect(result.unmeasured).toEqual([]);
	const [photo] = await readPhotos();
	expect(photo.sha256).toBe(
		createHash("sha256").update(portrait()).digest("hex"),
	);
	expect(photo.head.image).toEqual([100, 80]);
	expect(photo.head.box.slice(0, 3)).toEqual([35, 10, 30]);
});

test("names the photos where no head was found, and keeps them", async () => {
	const result = await run([one], [["One", "Ace"]]);
	expect(result.unmeasured).toEqual(["One-Ace"]);
	const [photo] = await readPhotos();
	expect(photo).not.toHaveProperty("head");
});

test("a head corrected by hand goes before the one measured", async () => {
	const head: PhotoHead = { image: [100, 80], box: [30, 5, 40, 45], end: 80 };
	const signed = createHash("sha256").update(portrait()).digest("hex");
	vi.spyOn(correctedHeads, "get").mockImplementation((sha256) =>
		sha256 === signed ? head : undefined,
	);
	await run([one], [["One", "Ace"]], () => new Response(portrait()));
	expect((await readPhotos())[0].head).toEqual(head);
});

test("a failed download keeps the photo there was (#2066)", async () => {
	await run([one], [["One", "Ace"]], () => new Response(portrait()));
	const before = await readPhotos();
	await rm(cacheFile(root, `${folder}Ace.png`));
	const down = await run([one], [["One", "Ace"]], () => {
		throw new TypeError("fetch failed");
	});
	expect(await readPhotos()).toEqual(before);
	expect(down.photos).toBe(1);
	expect(down.unmatched).toEqual([]);
	expect(down.kept).toEqual([
		{ player: "One-Ace", reason: expect.stringContaining("fetch failed") },
	]);
	// What does come, and is not a photo, takes its place away.
	const page = await run([one], [["One", "Ace"]], () => new Response("<html>"));
	expect(page).toMatchObject({ photos: 0, kept: [] });
});

test("a club without a match keeps the photos of its players (#2220)", async () => {
	await run([one], [["One", "Ace"]], () => new Response(portrait()));
	const before = await readPhotos();
	const roster: [string, string][] = [
		["One", "Ace"],
		["One", "New"],
	];
	const gone = await run([], roster);
	expect(await readPhotos()).toEqual(before);
	expect(gone.kept).toEqual([
		{ player: "One-Ace", reason: "no team in the league" },
	]);
	expect(gone.unmatched).toEqual([
		{ player: "One-New", reason: "no team in the league" },
	]);
});

test.each([
	["before it was measured", {}],
	["by another version", { measured: headVersion - 1 }],
])("a photo cached %s is read again", async (_, version) => {
	const url = `${folder}Ace.png`;
	const old = {
		sha256: "a".repeat(64),
		size: 8,
		mime: "image/png",
		...version,
	};
	const stale = () =>
		writeFile(cacheFile(root, url), JSON.stringify({ retrievedAt, body: old }));
	await stale();
	await run([one], [["One", "Ace"]], () => new Response(portrait()));
	expect((await readPhotos())[0].head.image).toEqual([100, 80]);
	await stale();
	await expect(
		writePhotos({ cacheDir: root, outputDir: root, offline: true }),
	).rejects.toThrow(StaleCache);
});

test("a head corrected by hand is one of today's photos", async () => {
	const { photos } = realPhotosSchema.parse(
		JSON.parse(
			await readFile(
				new URL(
					"../../packages/core/content/real/photos.json",
					import.meta.url,
				),
				"utf8",
			),
		),
	);
	for (const [sha256, head] of correctedHeads)
		expect(photos.find((photo) => photo.sha256 === sha256)?.head).toEqual(head);
});
