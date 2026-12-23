import {
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	rm,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { Client } from "./client.ts";
import { writeLegends } from "./legend-content.ts";
import { acquireSurvey } from "./legend-queries.ts";
import { acquireOtherPicks } from "./legend-stats.ts";
import { selection } from "./legend-survey.ts";
import { finalPoints, parseLegends } from "./legends.ts";

const worlds = "World Championship";
const main = "2016 Season World Championship";
const regional = "LCK/2016 Season/Regional Finals";
test("only the Worlds main event awards title and runner-up points", () => {
	for (const Page of [
		regional,
		`${main}/Play-In`,
		"2016 International Wildcard Qualifier",
		"LPL/2016 Season/Regional Finals",
	]) {
		expect(finalPoints({ League: worlds, Place: "1", Page })).toBe(0);
	}
	expect(finalPoints({ League: worlds, Place: "2", Page: main })).toBe(5);
	expect(
		finalPoints({
			League: worlds,
			Place: "1",
			Page: "2017 Season World Championship/Main Event",
		}),
	).toBe(10);
});
test("two players tied at 25 enter together; a regional appearance or a play-in cannot break the threshold", () => {
	const ids = ["A", "B", "C", "D"];
	const people = ids.map((Link) => ({
		Link,
		Birthdate: "1995",
		LastYear: "2016",
	}));
	const finals = ids.flatMap((Link) =>
		["2013", "2014"].map((Year) => ({
			Link,
			Year,
			Page: `${Year} Season World Championship`,
			League: worlds,
			Place: "1",
		})),
	);
	const games = ids.flatMap((Link, i) => [
		...["2013", "2014", "2015", "2016"].map((Year) => ({
			Link,
			Year,
			Games: "30",
			League: "LoL Champions Korea",
		})),
		{
			Link,
			Year: "2016",
			League: worlds,
			Pages:
				i < 2 ? `${regional},${main}` : i === 2 ? regional : `${main}/Play-In`,
		},
		{ Link, Year: "2016", League: worlds, Pages: i < 2 ? main : regional },
	]);
	const result = selection({ people, finals, games }, new Map(), 2026);
	expect(result.players.map((p) => [p.id, p.points])).toEqual([
		["A", 25],
		["B", 25],
	]);
	expect(result.players[0]?.history.at(-1)?.internationalEvents).toBe(1);
});
test("a last year in an academy or a listed exception joins the pool years; unknown leagues do not", () => {
	const games = ["2013", "2014", "2015", "2016"].map((Year) => ({
		Link: "A",
		Year,
		Games: "30",
		League: "LoL Champions Korea",
	}));
	const finals = ["2013", "2014", "2015"].map((Year) => ({
		Link: "A",
		Year,
		Page: `${Year} Season World Championship`,
		League: worlds,
		Place: "1",
	}));
	const people = [
		{
			Link: "A",
			Birthdate: "1995",
			LastYear: "2023",
			Leagues:
				"2016|LoL Champions Korea,2023|NA Academy League,2023|LPL All-Star 2022,2023|Unknown Cup",
		},
	];
	const [player] = selection(
		{ people, finals, games },
		new Map(),
		2026,
	).players;
	expect(player?.games.filter((r) => r.Year === "2023")).toEqual([
		{ Year: "2023", League: "NA Academy League" },
		{ Year: "2023", League: "LPL All-Star 2022" },
	]);
	expect(games).toHaveLength(4);
});
test("a last year in a league that is also a second division keeps its games", () => {
	const games = ["2020", "2021"].map((Year) => ({
		Link: "Ning",
		Year,
		Games: "30",
		League: "Pacific Championship Series",
	}));
	const people = [
		{
			Link: "Ning",
			Birthdate: "1998",
			LastYear: "2021",
			Leagues: "2021|Pacific Championship Series",
		},
	];
	const [player] = selection(
		{ people, finals: [], games },
		new Map(),
		2026,
	).players;
	expect(player?.points).toBe(2);
	expect(player?.history.map((s) => s.games)).toEqual([30, 30]);
});
const veteran = {
	people: [{ Link: "Ace", Birthdate: "1995", LastYear: "2016" }],
	games: ["2013", "2014", "2015", "2016"].map((Year) => ({
		Link: "Ace",
		Year,
		Games: "30",
		League: "LoL Champions Korea",
	})),
	finals: ["2013", "2014", "2015"].map((Year) => ({
		Link: "Ace",
		Year,
		Page: `${Year} Season World Championship`,
		League: worlds,
		Place: "1",
		Role: "Mid",
	})),
};
test("a title recorded with two roles counts once in the points and the history", () => {
	const [title] = veteran.finals;
	const finals = [
		{ ...title, Role: "Coach" },
		...veteran.finals,
		{ ...title, Role: "Top" },
	];
	const [player] = selection({ ...veteran, finals }, new Map(), 2026).players;
	expect(player?.points).toBe(34);
	expect(player?.history.map((s) => s.internationalTitles)).toEqual([
		1, 1, 1, 0,
	]);
});
test("a player on a roster or on the staff stays out whatever the case of the link", () => {
	for (const link of ["Ace", "ace"])
		expect(
			selection(veteran, new Map([[link, "staff"]]), 2026).players,
		).toEqual([]);
	expect(
		selection(veteran, new Map([["Acer", "staff"]]), 2026).players,
	).toHaveLength(1);
});
test("a last year in the PCS asks for its picks since it is a second division", async () => {
	const cacheDir = await mkdtemp(join(tmpdir(), "legend-pcs-"));
	try {
		for (const [Year, asked] of [
			["2024", 0],
			["2025", 1],
		] as const) {
			const people = [
				{
					...veteran.people[0],
					Link: "Ace",
					LastYear: Year,
					Leagues: `${Year}|Pacific Championship Series`,
				},
			];
			const [player] = selection(
				{ ...veteran, people },
				new Map(),
				2028,
			).players;
			const client = new Client({
				cacheDir,
				sleep: async () => {},
				fetch: async () => Response.json({ cargoquery: [] }),
			});
			await acquireOtherPicks(
				client,
				(player?.games ?? []).filter((r) => r.Year === Year),
			);
			expect(client.queries.size).toBe(asked);
		}
	} finally {
		await rm(cacheDir, { recursive: true, force: true });
	}
});
test("Cargo matches links without case, so a lowercase link counts for its player", () => {
	const people = [{ Link: "Ace", Birthdate: "1995", LastYear: "2016" }];
	const games = ["2013", "2014", "2015", "2016"].map((Year) => ({
		Link: Year === "2014" ? "ace" : "Ace",
		Year,
		Games: "30",
		League: "LoL Champions Korea",
	}));
	const finals = ["2013", "2014", "2015"].map((Year) => ({
		Link: "ace",
		Year,
		Page: `${Year} Season World Championship`,
		League: worlds,
		Place: "1",
	}));
	const [player] = selection(
		{ people, finals, games },
		new Map(),
		2026,
	).players;
	expect(player?.points).toBe(34);
	expect(player?.history.map((s) => s.games)).toEqual([30, 30, 30, 30]);
});
test("selection runs grouped Cargo queries by season, hashes disambiguators and replays offline", async () => {
	const cacheDir = await mkdtemp(join(tmpdir(), "legend-query-"));
	try {
		const client = new Client({
			cacheDir,
			sleep: async () => {},
			fetch: async () =>
				Response.json({ cargoquery: [{ title: { Link: "Test (Private)" } }] }),
		});
		const rows = await acquireSurvey(client, 2014);
		const urls = [...client.queries.keys()].map((s) => new URL(s).searchParams);
		for (const table of [
			"Players=",
			"TournamentResults=",
			"ScoreboardPlayers=",
		])
			expect(
				urls.some((p) =>
					p
						.get("tables")
						?.split(",")
						.some((t) => t.startsWith(table)),
				),
			).toBe(true);
		expect(
			urls.every((p) => p.has("group_by") && !p.toString().includes("Private")),
		).toBe(true);
		expect(urls.some((p) => p.get("where")?.includes("2014"))).toBe(true);
		expect(
			Object.values(rows).every((group) =>
				group.every((r: { Link?: string | null }) =>
					r.Link?.startsWith("Test~"),
				),
			),
		).toBe(true);
		const next = new Client({
			cacheDir,
			sleep: async () => {},
			fetch: async (input) => {
				const where = new URL(String(input)).searchParams.get("where");
				expect(where).toMatch(/2013|2015/);
				return Response.json({ cargoquery: [] });
			},
		});
		await acquireSurvey(next, 2015);
		expect(next.queries.size).toBe(client.queries.size + 2);
		for (const name of await readdir(cacheDir))
			expect(await readFile(join(cacheDir, name), "utf8")).not.toContain(
				"Private",
			);
		expect(
			await acquireSurvey(new Client({ cacheDir, offline: true }), 2014),
		).toEqual(rows);
	} finally {
		await rm(cacheDir, { recursive: true, force: true });
	}
});
test("the last official year ignores showmatches and events without a league", async () => {
	const cacheDir = await mkdtemp(join(tmpdir(), "legend-people-"));
	try {
		const client = new Client({
			cacheDir,
			sleep: async () => {},
			fetch: async () => Response.json({ cargoquery: [] }),
		});
		await acquireSurvey(client, 2014);
		const people = [...client.queries.keys()]
			.map((s) => new URL(s).searchParams)
			.find((p) => p.get("fields")?.includes("LastYear"));
		expect(people?.get("where")).toContain("T.TournamentLevel<>'Showmatch'");
		expect(people?.get("where")).toContain("T.League<>''");
	} finally {
		await rm(cacheDir, { recursive: true, force: true });
	}
});
const url = new URL(
	"../../packages/core/content/real/legends.json",
	import.meta.url,
);
test("published selection includes its source queries", async () => {
	const file = parseLegends(await readFile(url, "utf8"));
	for (const table of ["Players=", "TournamentResults="])
		expect(
			file.provenance.queries.some((q) =>
				new URL(q.url).searchParams
					.get("tables")
					?.split(",")
					.some((s) => s.startsWith(table)),
			),
		).toBe(true);
});
test("a missing query URL is a provenance error", async () => {
	const file = JSON.parse(await readFile(url, "utf8"));
	delete file.provenance.queries[0].url;
	expect(() => parseLegends(JSON.stringify(file))).toThrow(
		"Invalid legends provenance",
	);
});
test.each([
	{ role: "bench" },
	{ birthDate: "1995-02-30" },
	{ primeYear: 2030 },
	{ primeYear: 2016.5 },
	{ attributes: {} },
	{ lanes: 39 },
	{ lanes: 98 },
	{ status: "rule", points: 24.5 },
])("reject malformed legend %j", async (change) => {
	const file = JSON.parse(await readFile(url, "utf8"));
	const p = file.players[0];
	if ("lanes" in change) p.attributes.lanes = change.lanes;
	else Object.assign(p, change);
	expect(() => parseLegends(JSON.stringify(file))).toThrow(
		"Invalid legends roster",
	);
});

test("generate a non-default season with an empty cache, then reproduce all bytes offline", async () => {
	const root = await mkdtemp(join(tmpdir(), "legend-content-"));
	const cacheDir = join(root, "history");
	const champion = { id: "Annie", name: "Annie" };
	const game = {
		Link: "Froggen",
		Role: "Mid",
		League: "LoL The Champions",
		Games: "30",
	};
	const fetch: typeof globalThis.fetch = async (input) => {
		const params = new URL(String(input)).searchParams;
		const fields = params.get("fields");
		if (!fields) return Response.json({ data: { Annie: champion } });
		const cargo = (...titles: Record<string, string>[]) =>
			Response.json({ cargoquery: titles.map((title) => ({ title })) });
		if (fields.includes("LastYear"))
			return cargo({ Link: "Froggen", Birthdate: "1989", LastYear: "2012" });
		if (!params.get("where")?.includes("2012") || fields.includes("Place"))
			return cargo();
		if (fields.includes("Picks"))
			return cargo({
				...game,
				Team: "Club",
				Minutes: "900",
				Won: "Yes",
				Picks: "Annie",
			});
		return cargo({ ...game, CS: "6000", K: "60", D: "60", A: "150" });
	};
	try {
		await mkdir(join(root, "champions"));
		await writeFile(
			join(root, "champions/champions.json"),
			JSON.stringify([champion]),
		);
		for (const file of [
			"players",
			"staff",
			"second-division-players",
			"second-division-staff",
		])
			await writeFile(join(root, `${file}.json`), "[]");
		const build = async (offline: boolean) => {
			const client = new Client({
				cacheDir,
				offline,
				fetch,
				sleep: async () => {},
			});
			await writeLegends(client, root, root, 2014);
			return readFile(join(root, "legends.json"), "utf8");
		};
		const file = await build(false);
		expect(parseLegends(file)).toMatchObject({
			season: 2014,
			players: [{ id: "Froggen", primeYear: 2012, status: "exception" }],
		});
		const careers = () => readFile(join(root, "player-careers.json"), "utf8");
		const written = await careers();
		expect(await build(true)).toBe(file);
		expect(await careers()).toBe(written);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
