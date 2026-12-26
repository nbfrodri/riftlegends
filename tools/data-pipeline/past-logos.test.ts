import { createHash } from "node:crypto";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { realLogosSchema } from "@rift-legends/contracts/real-logos";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { teamsUrl } from "./logos.ts";
import { clubsWithoutLogo, laterBrands } from "./past-clubs.ts";
import { writePastLogos } from "./past-logos.ts";
import { parsePlayerHonours } from "./player-honours.ts";

const realDir = fileURLToPath(
	new URL("../../packages/core/content/real/", import.meta.url),
);
const json = async (dir: string, file: string) =>
	JSON.parse(await readFile(join(dir, file), "utf8"));
const logosOf = async (dir: string, file: string) =>
	realLogosSchema.parse(await json(dir, file)).logos;

/** Every champion and finalist since 2011, by its name of that time. */
const { competitions } = parsePlayerHonours(
	await readFile(join(realDir, "player-honours.json"), "utf8"),
);
const finalists = new Set(
	competitions.flatMap(({ champion, runnerUp }) =>
		[champion, runnerUp].flatMap((club) => (club ? [club.name] : [])),
	),
);

describe("the committed past-logos.json (#2109)", () => {
	it("gives each champion and finalist one logo, or lists it without one", async () => {
		const present = (await logosOf(realDir, "logos.json")).map((l) => l.team);
		const past = (await logosOf(realDir, "past-logos.json")).map((l) => l.team);
		const known = [...present, ...past, ...clubsWithoutLogo];
		expect(new Set(known).size).toBe(known.length);
		expect([...finalists].filter((name) => !known.includes(name))).toEqual([]);
	});

	it("shows an organisation's present logo only where it is said to", async () => {
		const present = await logosOf(realDir, "logos.json");
		const past = await logosOf(realDir, "past-logos.json");
		const presentImages = new Set(present.map(({ sha256 }) => sha256));
		expect(
			past
				.filter(({ sha256 }) => presentImages.has(sha256))
				.map(({ team }) => team)
				.sort(),
		).toEqual(Object.keys(laterBrands).sort());
	});

	it("has no placeholder image of the source", async () => {
		const files = (await logosOf(realDir, "past-logos.json")).map(({ url }) =>
			url.slice(url.lastIndexOf("/") + 1),
		);
		const placeholder = /^(?:tbd|LCK|LCS|LEC|LPL)\b|LOLESPORTSICON|unknown/i;
		expect(files.filter((file) => placeholder.test(file))).toEqual([]);
	});
});

const png = Buffer.concat([
	Buffer.from("89504e470d0a1a0a", "hex"),
	Buffer.from("logo"),
]);
const digest = {
	sha256: createHash("sha256").update(png).digest("hex"),
	size: png.length,
	mime: "image/png",
};
const teams = "http://static.lolesports.com/teams";
const rng = "1631819360134_rng-2021-worlds.png";
const apiTeam = (slug: string, image: string | null) => ({
	slug,
	name: slug,
	code: slug,
	image,
	status: "active",
	homeLeague: null,
});

describe("writePastLogos", () => {
	let dir: string;
	beforeEach(async () => {
		dir = await mkdtemp(join(tmpdir(), "rift-past-logos-"));
		await cp(join(realDir, "logos.json"), join(dir, "logos.json"));
	});
	afterEach(() => rm(dir, { recursive: true, force: true }));

	let run = 0;
	const write = (apiTeams: unknown[], image = () => new Response(png)) =>
		writePastLogos({
			cacheDir: join(dir, `raw-${++run}`),
			outputDir: dir,
			fetch: async (input) =>
				String(input) === teamsUrl
					? Response.json({ data: { teams: apiTeams } })
					: image(),
			now: () => 1000,
			sleep: async () => {},
		});
	const logo = async (team: string) =>
		(await logosOf(dir, "past-logos.json")).find((row) => row.team === team);

	it("takes the reviewed image, once however many teams list it", async () => {
		const result = await write([
			apiTeam("royal-never-give-up", `${teams}/${rng}`),
			apiTeam("rng-again", `${teams}/${rng}`),
			apiTeam("flash-wolves", null),
		]);
		expect(await logo("Royal Never Give Up")).toEqual({
			team: "Royal Never Give Up",
			url: `https://static.lolesports.com/teams/${rng}`,
			...digest,
		});
		expect(result.unmatched).toContainEqual({
			team: "Flash Wolves",
			reason: "the reviewed image is no longer listed",
		});
	});

	it("never takes the new image of a club that changed it", async () => {
		await write([apiTeam("royal-never-give-up", `${teams}/new-brand.png`)]);
		expect(await logo("Royal Never Give Up")).toBeUndefined();
	});

	it("copies the present logo to the former names without their own", async () => {
		await write([]);
		const present = await logosOf(dir, "logos.json");
		expect(await logo("DAMWON Gaming")).toEqual({
			...present.find(({ team }) => team === "Dplus Kia"),
			team: "DAMWON Gaming",
		});
	});

	it("keeps the last logo when the source drops it or its download fails", async () => {
		const listed = [apiTeam("royal-never-give-up", `${teams}/${rng}`)];
		await write(listed);
		const before = await logo("Royal Never Give Up");
		const dropped = await write([]);
		expect(await logo("Royal Never Give Up")).toEqual(before);
		expect(
			dropped.unmatched.find(({ team }) => team === "Royal Never Give Up")
				?.reason,
		).toMatch(/kept the previous logo/);
		await write(listed, () => new Response("", { status: 403 }));
		expect(await logo("Royal Never Give Up")).toEqual(before);
	});

	it("writes the same bytes again", async () => {
		const listed = [apiTeam("royal-never-give-up", `${teams}/${rng}`)];
		await write(listed);
		const first = await readFile(join(dir, "past-logos.json"), "utf8");
		await write(listed);
		expect(await readFile(join(dir, "past-logos.json"), "utf8")).toBe(first);
	});

	it("stops without logos.json, which holds the present ones", async () => {
		await writeFile(join(dir, "logos.json"), "{}");
		await expect(write([])).rejects.toThrow();
	});
});
