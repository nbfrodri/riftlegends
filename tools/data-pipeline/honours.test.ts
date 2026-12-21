import { copyFile, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { type CargoRow, Client, cacheFile } from "./client.ts";
import { history, parseHistory, type YearData } from "./history.ts";
import { buildHonours } from "./honours.ts";
import { person } from "./normalization.ts";
import { leagues } from "./scope.ts";

const real = fileURLToPath(
	new URL("../../packages/core/content/real/", import.meta.url),
);
const lck = "LoL Champions Korea";
const worlds = "World Championship";
const result = (Page: string, League: string, fields: CargoRow = {}) => ({
	Link: "Faker",
	Page,
	League,
	Place: "1",
	Team: "T1",
	Role: "Mid",
	...fields,
});
const award = (Display: string, Page: string, fields: CargoRow = {}) => ({
	Link: "Faker",
	Page,
	League: lck,
	Playoffs: "0",
	Display,
	...fields,
});
const year = (fields: Partial<YearData>): YearData => ({
	year: 2024,
	games: [],
	events: [],
	results: [],
	awards: [],
	...fields,
});
const honoursOf = (fields: Partial<YearData>, team = (name: string) => name) =>
	buildHonours([year(fields)], ["Faker"], team).get("Faker");

test("F3: titles and lost finals are split by event, with the club of each one", () => {
	const honours = honoursOf(
		{
			results: [
				result("LCK/2024 Season/Summer Playoffs", lck, {
					Team: "SK Telecom T1",
				}),
				result("2024 Season World Championship/Main Event", worlds),
				result("2024 Mid-Season Invitational", "Mid-Season Invitational", {
					Place: "2",
				}),
				result("2024 First Stand", "First Stand"),
			],
		},
		(name) => (name === "SK Telecom T1" ? "T1" : name),
	);
	expect(honours).toMatchObject({
		titles: [
			{ year: 2024, event: "worlds", team: "T1" },
			{ year: 2024, event: "firstStand", team: "T1" },
			{ year: 2024, event: "league", team: "T1" },
		],
		lostFinals: [{ year: 2024, event: "msi", team: "T1" }],
	});
});

test("F3: qualifiers, play-ins and staff roles give no honour, and a repeated row counts once", () => {
	const title = result("LCK/2024 Season/Summer Playoffs", lck);
	const honours = honoursOf({
		results: [
			title,
			{ ...title, Role: "Sub" },
			result("LCK/2024 Season/Spring Playoffs", lck, { Role: "Coach" }),
			result("LCK/2024 Season/Road to MSI", lck),
			result("LCK/2024 Season/Season Play-In", lck),
			result("LCK/2024 Season/Regional Finals", worlds),
			result("2024 Season World Championship/Play-In", worlds),
		],
	});
	expect(honours?.titles).toEqual([
		{ year: 2024, event: "league", team: "T1" },
	]);
	expect(honours?.lostFinals).toEqual([]);
});

test("F3: awards are counted by kind, whatever their wording", () => {
	const season = "LCK/2024 Season/Summer Season";
	const playoffs = "LCK/2024 Season/Summer Playoffs";
	const honours = honoursOf({
		awards: [
			award("Most Valuable Player", season),
			award("Regular Season MVP", "LCK/2024 Season/Spring Season"),
			award("Finals MVP", playoffs, { Playoffs: "1" }),
			award("Most Valuable Player", "2024 Mid-Season Invitational", {
				League: "Mid-Season Invitational",
			}),
			award("All Pro Team", season),
			award("2nd All-Pro Team", "LCK/2024 Season/Spring Season"),
			award("Outstanding Rookie", season),
			award("Nirvana All Pro Team", season),
		],
	});
	expect(honours?.awards).toEqual({
		leagueMvp: 2,
		finalsMvp: 2,
		allPro1: 1,
		allPro2: 1,
		allPro3: 0,
	});
});

test("F3: an MVP filed under the playoffs is the final's unless the page holds the season awards", () => {
	const mvp = (Page: string) =>
		award("Most Valuable Player", Page, { Playoffs: "1" });
	const other = (Display: string, Page: string) =>
		award(Display, Page, { Playoffs: "1", Link: "Somebody" });
	const honours = honoursOf({
		awards: [
			mvp("Final only"),
			mvp("With finals MVP"),
			other("Finals MVP", "With finals MVP"),
			mvp("With ideal team"),
			other("All Pro Team", "With ideal team"),
		],
	});
	expect(honours?.awards).toMatchObject({ finalsMvp: 1, leagueMvp: 2 });
});

test("F3: an award that is not recorded stays at 0 and marked as estimated", () => {
	const honours = honoursOf({
		games: [{ Link: "Faker", Games: "20" }],
		awards: [award("Finals MVP", "LCK/2024 Season/Summer Playoffs")],
	});
	expect(honours).toEqual({
		titles: [],
		lostFinals: [],
		awards: { leagueMvp: 0, finalsMvp: 1, allPro1: 0, allPro2: 0, allPro3: 0 },
		starterYears: 1,
		estimated: ["leagueMvp", "allPro1", "allPro2", "allPro3"],
	});
});

test("F3: a year as a starter takes 20 games in main leagues, over every position", () => {
	const games = (Games: string, Role = "Mid") => ({
		Link: "Faker",
		Role,
		Games,
	});
	const years = [
		year({ year: 2022, games: [games("19")] }),
		year({ year: 2023, games: [games("12"), games("8", "Top")] }),
		year({ year: 2024, games: [games("88")] }),
	];
	const honours = buildHonours(years, ["Faker"], (name) => name);
	expect(honours.get("Faker")?.starterYears).toBe(2);
});

let dir: string;
beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "rift-honours-"));
});
afterEach(async () => rm(dir, { recursive: true, force: true }));

test("F3: two runs without network give the same bytes, with the club's current id", async () => {
	for (const { id } of leagues) {
		const file = `${id.toLowerCase()}.json`;
		await copyFile(join(real, file), join(dir, file));
	}
	const rows: Record<string, CargoRow[]> = {
		"ScoreboardPlayers=SP,Tournaments=T": [{ Link: "Faker", Games: "88" }],
		"TournamentPlayers=TP,TournamentResults=TR,Tournaments=T": [
			result("LCK/2025 Season/Season Playoffs", lck, { Team: "SK Telecom T1" }),
			result("LCK/2025 Season/Season Playoffs", lck, {
				Link: "Stranger (Real Name)",
			}),
		],
		"IndividualAchievements=IA,Tournaments=T": [
			award("Finals MVP", "LCK/2025 Season/Season Playoffs"),
		],
		Teams: [{ OverviewPage: "T1", Name: "T1", Short: "T1", Image: "" }],
		TeamRedirects: [{ AllName: "SK Telecom T1", Page: "T1" }],
	};
	const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
		const params = new URL(String(input)).searchParams;
		const titles =
			rows[params.get("tables") ?? ""]?.filter(
				() =>
					!params.get("where")?.includes("'SK Telecom T1'") ||
					params.get("tables") !== "Teams",
			) ?? [];
		return Response.json({ cargoquery: titles.map((title) => ({ title })) });
	});
	const cacheDir = join(dir, "history");
	const options = {
		outputDir: dir,
		cacheDir,
		teamsCacheDir: join(dir, "raw"),
		span: 1,
		fetch,
		sleep: async () => {},
	};
	const run = async (offline: boolean) => {
		await history({ ...options, offline });
		return readFile(join(dir, "history.json"), "utf8");
	};
	const online = await run(false);
	const requests = fetch.mock.calls.length;
	for (const _ of [1, 2]) {
		await rm(join(dir, "history.json"));
		expect(await run(true)).toBe(online);
	}
	expect(fetch).toHaveBeenCalledTimes(requests);
	const file = parseHistory(online);
	expect(file.players).toHaveLength(1);
	expect(file.players[0]?.honours).toMatchObject({
		titles: [{ year: 2025, event: "league", team: "T1" }],
		awards: { finalsMvp: 1 },
		starterYears: 1,
	});
	expect(file.provenance).toMatchObject({
		source: "Leaguepedia",
		licence: "CC BY-SA 3.0",
	});
	const urls = file.provenance.queries.map(({ url }) => url);
	expect(urls.some((url) => url.includes("TeamRedirects"))).toBe(true);
	// The closed-season cache never keeps a real name.
	for (const url of urls.filter((url) => url.includes("TournamentPlayers")))
		expect(await readFile(cacheFile(cacheDir, url), "utf8")).toContain(
			person("Stranger (Real Name)").id,
		);
	expect(new Client({ cacheDir }).queries.size).toBe(0);
});

test("malformed honours are rejected", () => {
	const honours = honoursOf({
		results: [result("LCK/2024 Season/Summer Playoffs", lck)],
	});
	const parse = (value: unknown) =>
		parseHistory(
			JSON.stringify({
				players: [{ id: "Faker", seasons: [], honours: value }],
			}),
		);
	expect(parse(honours).players[0]?.honours).toEqual(honours);
	for (const change of [
		{ titles: [{ year: 2024, event: "allStar", team: "T1" }] },
		{ lostFinals: [{ year: 2024, event: "league" }] },
		{ awards: { leagueMvp: -1 } },
		{ starterYears: 1.5 },
		{ estimated: ["finalsMvp", "worlds"] },
	])
		expect(() => parse({ ...honours, ...change })).toThrow(
			"Invalid history field",
		);
});
