import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RealPlayerCareers } from "@rift-legends/contracts/real-player-careers";
import { expect, test } from "vitest";
import { type CargoRow, Client } from "./client.ts";
import recorded from "./fixtures/leaguepedia/player-clubs.json" with {
	type: "json",
};
import { parseHistory } from "./history.ts";
import {
	acquirePlayerClubs,
	buildPlayerCareers,
	parsePlayerCareers,
	playerCareers,
} from "./player-careers.ts";
import { serializePlayers } from "./queries.ts";

const lck = "LoL Champions Korea";
const rows = [
	{ Link: "kiin", Year: "2017", Team: "Ever8", Leagues: lck },
	{ Link: "Kiin", Year: "2019", Team: "B", Leagues: `World Cup,${lck}` },
	{ Link: "Kiin", Year: "2019", Team: "A", Leagues: "Tencent LoL Pro League" },
	{ Link: "Kiin", Year: "2019", Team: "A", Leagues: "LoL Development League" },
	{ Link: "Kiin", Year: "2020", Team: "A", Leagues: "World Championship" },
	{ Link: "Stranger", Year: "2019", Team: "A", Leagues: lck },
	{ Link: null, Year: "2019", Team: "A", Leagues: lck },
];
const yearsOf = (id: string, of: readonly CargoRow[]) =>
	buildPlayerCareers(of, [id])[0]?.years;

test("each player of the content gets the regions and the clubs of each year", () => {
	expect(buildPlayerCareers(rows, ["Kiin", "Nobody"])).toEqual([
		{
			id: "Kiin",
			years: [
				{ year: 2017, regions: ["LCK"], clubs: ["Ever8"] },
				{ year: 2019, regions: ["LCK", "LPL"], clubs: ["A", "B"] },
				{ year: 2020, regions: [], clubs: ["A"] },
			],
		},
	]);
});

test("the order of the Leaguepedia rows does not change the file", () => {
	const redirected = [
		...rows,
		{ Link: "Old", Page: "Kiin", Year: "2016", Team: "C", Leagues: lck },
	];
	expect(buildPlayerCareers([...redirected].reverse(), ["Kiin"])).toEqual(
		buildPlayerCareers(redirected, ["Kiin"]),
	);
});

test("#1980: games under a link that redirects to the player's page are theirs", () => {
	const row = { Year: "2020", Team: "A", Leagues: lck };
	const known = [{ year: 2020, regions: ["LCK"], clubs: ["A"] }];
	expect(
		yearsOf("Knight", [{ ...row, Link: "Knight9", Page: "Knight" }]),
	).toEqual(known);
	// The content can name the player by a link that is itself a redirect.
	const now = { Link: "Ahn~1", Page: "Ahn", Year: "2021", Team: "B" };
	expect(yearsOf("Ahn~1", [{ ...row, Link: "Ahn", Page: "Ahn" }, now])).toEqual(
		[...known, { year: 2021, regions: [], clubs: ["B"] }],
	);
});

test("#1980: a page that two players of the content share places neither", () => {
	const row = { Page: "Same", Team: "A", Leagues: lck };
	const careers = buildPlayerCareers(
		[
			{ ...row, Link: "One", Year: "2020" },
			{ ...row, Link: "Two", Year: "2021" },
			{ ...row, Link: "One", Year: "2021" },
			{ ...row, Link: "Other", Year: "2022" },
		],
		["One", "Two"],
	);
	expect(
		careers.map(({ id, years }) => [id, years.map(({ year }) => year)]),
	).toEqual([
		["One", [2020, 2021]],
		["Two", [2021]],
	]);
});

test("#1980: a year without a club says why it is unknown", () => {
	const side = {
		Link: "Kiin",
		Year: "2018",
		Team: "Team Ocean Drake",
		Leagues: "North America Scouting Grounds",
	};
	const noTeam = { Link: "Kiin", Year: "2018", Team: "No Team", Leagues: lck };
	expect(yearsOf("Kiin", [side])).toEqual([
		{ year: 2018, regions: [], clubs: [], unknown: "event-side" },
	]);
	for (const Team of ["No Team", "", null])
		expect(yearsOf("Kiin", [{ ...noTeam, Team }, side])).toEqual([
			{ year: 2018, regions: ["LCK"], clubs: [], unknown: "no-team" },
		]);
	expect(yearsOf("Kiin", [side, noTeam, { ...noTeam, Team: "A" }])).toEqual([
		{ year: 2018, regions: ["LCK"], clubs: ["A"] },
	]);
});

const provenance = {
	source: "Leaguepedia",
	domain: "lol.fandom.com",
	retrievedAt: "2026-12-23T00:00:00.000Z",
	licence: "CC BY-SA 3.0",
	attribution: "Leaguepedia",
	queries: [{ url: "https://x", retrievedAt: "2026-12-23T00:00:00.000Z" }],
};

test("the file reads back, and a malformed one is an error", () => {
	const file: RealPlayerCareers = {
		provenance,
		season: 2026,
		players: buildPlayerCareers(rows, ["Kiin"]),
	};
	const body = serializePlayers(file);
	expect(parsePlayerCareers(body)).toEqual(file);
	expect(() =>
		parsePlayerCareers(body.replace('"year":2017', '"year":"x"')),
	).toThrow();
	// A club or a reason, never neither nor both.
	for (const broken of [
		body.replace('"clubs":["Ever8"]', '"clubs":[]'),
		body.replace('"clubs":["Ever8"]', '"clubs":["E"],"unknown":"no-team"'),
	]) {
		expect(broken).not.toBe(body);
		expect(() => parsePlayerCareers(broken)).toThrow();
	}
});

/** Leaguepedia's recorded rows of four players, by the year of each query. */
const replay: typeof fetch = async (input) => {
	const where = new URL(String(input)).searchParams.get("where") ?? "";
	const year = /T\.Year='(\d+)'/.exec(where)?.[1] ?? "";
	const titles = (recorded as Record<string, CargoRow[]>)[year] ?? [];
	return Response.json({ cargoquery: titles.map((title) => ({ title })) });
};

test("#1980: recorded rows give every year of a career its club, twice the same bytes offline", async () => {
	const cacheDir = await mkdtemp(join(tmpdir(), "player-clubs-"));
	const ids = ["ShowMaker", "Knight~27da4f1ac070fb82", "Blaber", "Gryffinn"];
	const build = async (offline: boolean) =>
		serializePlayers(
			await playerCareers(
				new Client({ cacheDir, offline, fetch: replay, sleep: async () => {} }),
				2026,
				ids,
			),
		);
	try {
		const body = await build(false);
		expect(await build(true)).toBe(body);
		expect(await build(true)).toBe(body);
		const file = parsePlayerCareers(body);
		// One query a year since 2011, the season in play included.
		expect(file.provenance.queries).toHaveLength(16);
		const clubs = (id: string) =>
			file.players
				.find((player) => player.id === id)
				?.years.map((row) => [row.year, row.clubs.join() || row.unknown]);
		expect(clubs("ShowMaker")).toEqual([
			[2018, "DAMWON Gaming"],
			[2019, "DAMWON Gaming"],
			[2020, "DAMWON Gaming"],
			[2021, "DWG KIA"],
			[2022, "DWG KIA"],
			[2023, "Dplus Kia"],
			[2024, "Dplus Kia"],
			[2025, "Dplus Kia"],
			[2026, "Dplus Kia"],
		]);
		expect(clubs("Knight~27da4f1ac070fb82")?.slice(1, 5)).toEqual([
			[2018, "Suning"],
			[2019, "Top Esports,Topsports Gaming"],
			[2020, "Top Esports"],
			[2021, "Top Esports"],
		]);
		expect(clubs("Blaber")).toEqual([[2017, "event-side"]]);
		expect(clubs("Gryffinn")).toContainEqual([2022, "no-team"]);
	} finally {
		await rm(cacheDir, { recursive: true, force: true });
	}
});

test("#1980: the queries name no player and the cache keeps no disambiguator", async () => {
	const cacheDir = await mkdtemp(join(tmpdir(), "player-clubs-"));
	try {
		const client = new Client({
			cacheDir,
			sleep: async () => {},
			fetch: async () =>
				Response.json({
					cargoquery: [
						{ title: { Link: "Test (Private)", Page: "Other (Private)" } },
					],
				}),
		});
		const [row] = await acquirePlayerClubs(client, 2011);
		expect(row?.Link).toMatch(/^Test~/);
		expect(row?.Page).toMatch(/^Other~/);
		for (const name of await readdir(cacheDir))
			expect(await readFile(join(cacheDir, name), "utf8")).not.toContain(
				"Private",
			);
	} finally {
		await rm(cacheDir, { recursive: true, force: true });
	}
});

test("#1980: every past year with official games of a real player has a club or its reason", async () => {
	const read = (name: string) =>
		readFile(
			new URL(`../../packages/core/content/real/${name}`, import.meta.url),
			"utf8",
		);
	const { season, players } = parsePlayerCareers(
		await read("player-careers.json"),
	);
	const histories = new Map(
		parseHistory(await read("history.json")).players.map(
			({ id, seasons }) => [id, seasons] as const,
		),
	);
	const missing = players.flatMap(({ id, years }) => {
		// The contract asks each of these years for a club or a reason.
		const known = new Set(years.map(({ year }) => year));
		return (histories.get(id) ?? [])
			.filter(({ year }) => year < season && !known.has(year))
			.map(({ year }) => `${id} ${year}`);
	});
	expect(players.length).toBeGreaterThan(300);
	expect(missing).toEqual([]);
	const past = players.flatMap(({ years }) =>
		years.filter(({ year }) => year < season),
	);
	const unknown = past.filter((row) => row.unknown).length;
	expect(unknown / past.length).toBeLessThan(0.01);
});
