import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { type CargoRow, Client, cacheFile } from "./client.ts";
import {
	buildHistory,
	history,
	parseHistory,
	withHonours,
	type YearData,
} from "./history.ts";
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
					Team: "DWG KIA",
				}),
				result("2024 Season World Championship/Main Event", worlds),
				result("2024 Mid-Season Invitational", "Mid-Season Invitational", {
					Place: "2",
				}),
				result("2024 First Stand", "First Stand"),
			],
		},
		(name) => (name === "DWG KIA" ? "Dplus Kia" : name),
	);
	expect(honours).toMatchObject({
		titles: [
			{ year: 2024, event: "worlds", team: "T1" },
			{ year: 2024, event: "firstStand", team: "T1" },
			{ year: 2024, event: "league", team: "Dplus Kia" },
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
		awards: [award("Finals MVP", "LCK/2024 Season/Summer Playoffs")],
	});
	expect(honours).toEqual({
		titles: [],
		lostFinals: [],
		awards: { leagueMvp: 0, finalsMvp: 1, allPro1: 0, allPro2: 0, allPro3: 0 },
		starterYears: 0,
		estimated: ["leagueMvp", "allPro1", "allPro2", "allPro3"],
	});
});

test("F3: a year as a starter takes 20 games in main leagues, and follows the published seasons", () => {
	const season = (year: number, games: number) => ({
		year,
		games,
		internationalEvents: 0,
		titles: 0,
		internationalTitles: 0,
	});
	const honours = honoursOf({});
	if (!honours) throw new Error("Missing honours");
	const seasons = [season(2022, 19), season(2023, 20), season(2024, 88)];
	const [player] = withHonours(
		[{ id: "Faker", seasons }],
		new Map([["Faker", honours]]),
	);
	expect(player?.honours?.starterYears).toBe(2);
	const file = { players: [{ ...player, seasons: seasons.slice(1, 2) }] };
	expect(() => parseHistory(JSON.stringify(file))).toThrow(
		"Invalid history field: starterYears",
	);
});

test("F3: a player listed with both finalists keeps only the title, in any row order", () => {
	const page = "2024 Season World Championship/Main Event";
	const lost = result(page, worlds, { Place: "2", Team: "BLG" });
	const won = result(page, worlds);
	for (const results of [
		[lost, won],
		[won, lost],
	])
		expect(honoursOf({ results })).toMatchObject({
			titles: [{ year: 2024, event: "worlds", team: "T1" }],
			lostFinals: [],
		});
});

test("F3: a player whose only record is a lost final or an award is kept", () => {
	const rows = year({
		results: [result("LCK/2024 Season/Summer Playoffs", lck, { Place: "2" })],
		awards: [
			award("All Pro Team", "LCK/2024 Season/Summer Season", { Link: "Zeus" }),
		],
	});
	const ids = ["Zeus", "Nobody", "Faker"];
	const players = withHonours(
		buildHistory([rows], ids),
		buildHonours([rows], ids, (name) => name),
	);
	expect(players.map(({ id, seasons }) => [id, seasons])).toEqual([
		["Faker", []],
		["Zeus", []],
	]);
});

test("F3: every published player has honours that agree with their seasons", async () => {
	const { players } = parseHistory(
		await readFile(join(real, "history.json"), "utf8"),
	);
	expect(players.length).toBeGreaterThan(300);
	for (const { id, seasons, honours } of players)
		expect(honours?.starterYears, id).toBe(
			seasons.filter(({ games }) => games >= 20).length,
		);
});

let dir: string;
beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "rift-honours-"));
});
afterEach(async () => rm(dir, { recursive: true, force: true }));

test("F3: two runs without network give the same bytes, with the club's page", async () => {
	for (const { id } of leagues) {
		const file = `${id.toLowerCase()}.json`;
		const snapshot = JSON.parse(await readFile(join(real, file), "utf8"));
		// The history reads the season and the ids of a snapshot, not its games,
		// which are nearly all of its bytes: one, the least the schema admits.
		const { previousGames: _, games, ...rest } = snapshot;
		await writeFile(
			join(dir, file),
			JSON.stringify({ ...rest, games: games.slice(0, 1) }),
		);
	}
	const rows: Record<string, CargoRow[]> = {
		"ScoreboardPlayers=SP,Tournaments=T": [{ Link: "Faker", Games: "88" }],
		"TournamentPlayers=TP,TournamentResults=TR,Tournaments=T": [
			result("LCK/2025 Season/Season Playoffs", lck, { Team: "DWG KIA" }),
			result("LCK/2025 Season/Season Playoffs", lck, {
				Link: "Stranger (Real Name)",
			}),
		],
		"IndividualAchievements=IA,Tournaments=T": [
			award("Finals MVP", "LCK/2025 Season/Season Playoffs"),
		],
		Teams: [{ OverviewPage: "Dplus Kia", Name: "Dplus Kia" }],
		TeamRedirects: [{ AllName: "DWG KIA", Page: "Dplus Kia" }],
	};
	const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
		const params = new URL(String(input)).searchParams;
		const titles =
			rows[params.get("tables") ?? ""]?.filter(
				() =>
					!params.get("where")?.includes("'DWG KIA'") ||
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
		titles: [{ year: 2025, event: "league", team: "Dplus Kia" }],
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
		{
			titles: [{ year: 2024, event: "worlds", team: "T1" }],
			lostFinals: [{ year: 2024, event: "worlds", team: "BLG" }],
		},
		{ estimated: ["finalsMvp", "worlds"] },
	])
		expect(() => parse({ ...honours, ...change })).toThrow(
			"Invalid history field",
		);
});
