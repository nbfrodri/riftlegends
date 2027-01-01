import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { type CargoRow, Client } from "./client.ts";
import recorded from "./fixtures/leaguepedia/player-honours.json" with {
	type: "json",
};
import { acquireHonours, type HonourYear } from "./honour-queries.ts";
import { packHonours, starterYears } from "./packed-honours.ts";
import {
	buildPlayerHonours,
	honoursReport,
	type Placing,
	parsePlayerHonours,
} from "./player-honours.ts";
import { provenanceOf, serializeRows } from "./queries.ts";

// Leaguepedia's recorded answers, by year: README of the fixtures.
const years: Readonly<Record<string, HonourYear>> = recorded;
const knight = "Knight~27da4f1ac070fb82";
const smash = "Smash~360aee8345636553";
const ids = ["Faker", "Caps", smash, "Poby", "JunJia", knight];
const { players, coverage } = buildPlayerHonours(Object.values(years), ids);
const honoursOf = (id: string) => players.find((player) => player.id === id);
const short = (entries: readonly Placing[] = []) =>
	entries.map(({ competition, team }) => `${competition}: ${team}`);

/** A year of one league with a final between A and B, for the cases without a record. */
const league = "LoL Champions Korea";
const phase = (Phase: string, fields: CargoRow = {}) => ({
	Phase,
	League: league,
	Year: "2024",
	Split: "Spring",
	Ends: "2024-04-14",
	Playoffs: "0",
	Qualifier: "0",
	...fields,
});
const season = "LCK/2024 Season/Spring Season";
const playoffs = "LCK/2024 Season/Spring Playoffs";
const final = [
	{ Phase: playoffs, Place: "1", Team: "A", Outcome: "Win" },
	{ Phase: playoffs, Place: "2", Team: "B", Outcome: "Loss" },
];
const game = (Link: string, Team: string, Phase = playoffs) => ({
	Phase,
	Team,
	Link,
	Page: Link,
});
const build = (fields: Partial<HonourYear>, of = ["P", "Q"]) =>
	buildPlayerHonours(
		[
			{
				phases: [phase(season), phase(playoffs, { Playoffs: "1" })],
				places: final,
				played: [],
				awards: [],
				...fields,
			},
		],
		of,
	).players;

test("R4: a substitute without a game has no title, one with games in another phase has it", () => {
	const roster = build({ played: [game("P", "A", season), game("R", "A")] });
	expect(roster).toMatchObject([
		{ id: "P", titles: [{ competition: "LCK 2024 Spring", team: "A" }] },
	]);
});

test("R4: a player of both finalists keeps the title, in any row order", () => {
	const played = [game("P", "B", season), game("P", "A"), game("Q", "B")];
	for (const rows of [played, [...played].reverse()])
		expect(build({ played: rows })).toEqual([
			expect.objectContaining({
				id: "P",
				titles: [expect.objectContaining({ team: "A" })],
				lostFinals: [],
			}),
			expect.objectContaining({
				id: "Q",
				titles: [],
				lostFinals: [expect.objectContaining({ team: "B" })],
			}),
		]);
});

test("R4: games under a link that redirects to the player's page are theirs", () => {
	const old = { ...game("P9", "A"), Page: "P" };
	expect(build({ played: [old] })[0]?.titles).toHaveLength(1);
});

test("R4: the leaders of two groups and an unfinished final give nothing", () => {
	const played = [game("P", "A"), game("Q", "B")];
	const [first, second] = final;
	const groups = final.map((row) => ({ ...row, Place: "1" }));
	for (const places of [
		groups,
		[
			{ ...first, Outcome: null },
			{ ...second, Outcome: null },
		],
		// The regular season does not stand for playoffs without a result.
		final.map((row) => ({ ...row, Phase: season })),
	])
		expect(build({ played, places: places as CargoRow[] })).toEqual([]);
});

test("R4: winning a qualifier is not a title", () => {
	const page = "LCK/2024 Season/Regional Finals";
	const places = final.map((row) => ({ ...row, Phase: page }));
	for (const phases of [
		[phase(page)],
		[phase(page.replace("Regional Finals", "Promotion"), { Qualifier: "1" })],
	])
		expect(build({ phases, places, played: [game("P", "A", page)] })).toEqual(
			[],
		);
});

test("R1: an award filed under two phases counts once, and an unknown one is left out", () => {
	const award = (Display: string, Phase: string, Playoffs = "0") => ({
		...game("P", "A", Phase),
		Display,
		League: league,
		Playoffs,
	});
	const awards = [
		award("Finals MVP", playoffs, "1"),
		award("Most Valuable Player", playoffs, "1"),
		award("Most Valuable Player", season),
		award("Outstanding Rookie", season),
	];
	expect(build({ awards })[0]?.awards).toEqual(
		["leagueMvp", "finalsMvp"].map((kind) => ({
			year: 2024,
			event: "league",
			competition: "LCK 2024 Spring",
			award: kind,
		})),
	);
});

test("R1: the splits of a year are two titles, each with its league and team of the time", () => {
	expect(short(honoursOf("Caps")?.titles)).toEqual([
		"EU LCS 2018 Spring: Fnatic",
		"EU LCS 2018 Summer: Fnatic",
		"LEC 2019 Spring: G2 Esports",
		"MSI 2019: G2 Esports",
		"LEC 2019 Summer: G2 Esports",
	]);
	expect(short(honoursOf("Caps")?.lostFinals)).toEqual([
		"Worlds 2018: Fnatic",
		"Worlds 2019: G2 Esports",
	]);
});

test("R4: a page of a phase is not a competition, and a shared one is a single title", () => {
	expect(coverage.map(({ name, champion }) => `${name}: ${champion}`)).toEqual([
		"LJL 2014 Winter: undefined",
		"LJL 2014 Spring: undefined",
		"LJL 2014 Summer: undefined",
		"LJL 2014 Grand Finals: DetonatioN FocusMe",
		"LPL 2017 Spring: Team WE",
		"Worlds 2017: Samsung Galaxy",
		"EU LCS 2018 Spring: Fnatic",
		"EU LCS 2018 Summer: Fnatic",
		"Worlds 2018: Invictus Gaming",
		"LEC 2019 Spring: G2 Esports",
		"MSI 2019: G2 Esports",
		"LEC 2019 Summer: G2 Esports",
		"Worlds 2019: FunPlus Phoenix",
		"MSI 2020: undefined",
		"MSI 2023: JD Gaming",
		"LCK 2023 Summer: Gen.G",
		"LCK 2025 Cup: Hanwha Life Esports",
		"LCP 2025 Split 1: CTBC Flying Oyster",
		"LTA 2025 Split 1: Team Liquid",
		"LCP 2025 Split 2: CTBC Flying Oyster",
		"LTA North 2025 Split 2: FlyQuest",
		"LTA South 2025 Split 2: FURIA",
		"LCK 2025: Gen.G",
		"LTA 2025 Championship: FlyQuest",
		"Worlds 2025: T1",
	]);
});

test("R4: the report names what has no final and the finalists without players", () => {
	const report = honoursReport({ players, coverage }).join("\n");
	expect(report).toContain(
		"without a final on record: 4 (LJL 2014 Winter, LJL 2014 Spring, LJL 2014 Summer, MSI 2020)",
	);
	expect(report).toContain("LJL 2014 Grand Finals");
});

test("R4: recorded games decide who has the title of a team", () => {
	expect(short(honoursOf("Faker")?.titles)).toEqual(["Worlds 2025: T1"]);
	// Smash played for T1 in 2025, but not at Worlds.
	const smashGames = years["2025"]?.played.filter(({ Link }) => Link === smash);
	expect(smashGames?.map(({ Team }) => Team)).toContain("T1");
	expect(honoursOf(smash)).toBeUndefined();
	// Poby only played in the regular season of the final that T1 lost.
	expect(short(honoursOf("Poby")?.lostFinals)).toEqual(["LCK 2023 Summer: T1"]);
	expect(short(honoursOf("JunJia")?.titles)).toEqual([
		"LCP 2025 Split 1: CTBC Flying Oyster",
		"LCP 2025 Split 2: CTBC Flying Oyster",
	]);
	// Filed under another link of the same page.
	expect(short(honoursOf(knight)?.titles)).toEqual(["MSI 2023: JD Gaming"]);
	expect(honoursOf(knight)?.awards).toContainEqual({
		year: 2023,
		event: "msi",
		competition: "MSI 2023",
		award: "finalsMvp",
	});
});

const withCache = async (run: (cacheDir: string) => Promise<void>) => {
	const cacheDir = await mkdtemp(join(tmpdir(), "player-honours-"));
	try {
		await run(cacheDir);
	} finally {
		await rm(cacheDir, { recursive: true, force: true });
	}
};
const answer = (rows: readonly CargoRow[]) =>
	Response.json({ cargoquery: rows.map((title) => ({ title })) });

/** Leaguepedia's recorded rows, by the year and the table of each query. */
const replay: typeof fetch = async (input) => {
	const params = new URL(String(input)).searchParams;
	const year = /T\.Year='(\d+)'/.exec(params.get("where") ?? "")?.[1] ?? "";
	const [table = ""] = (params.get("tables") ?? "").split("=");
	const kinds: Readonly<Record<string, keyof HonourYear>> = {
		Tournaments: "phases",
		TournamentPlayers: "places",
		ScoreboardPlayers: "played",
		IndividualAchievements: "awards",
	};
	const kind = kinds[table];
	return answer((kind && years[year]?.[kind]) ?? []);
};

test("two offline runs give the same bytes, and the file reads back", async () => {
	await withCache(async (cacheDir) => {
		const build = async (offline: boolean) => {
			const client = new Client({
				cacheDir,
				offline,
				fetch: replay,
				sleep: async () => {},
			});
			const rows = await acquireHonours(client, 2026);
			return serializeRows({
				provenance: provenanceOf(client.queries),
				season: 2026,
				...packHonours(buildPlayerHonours(rows, ids), starterYears(rows, ids)),
			});
		};
		const body = await build(false);
		expect(await build(true)).toBe(body);
		expect(await build(true)).toBe(body);
		const file = parsePlayerHonours(body);
		expect(
			file.players.map(({ titles }) =>
				titles.map((index) => file.competitions[index]?.name),
			),
		).toEqual(
			file.players.map(
				({ player }) =>
					honoursOf(player)?.titles.map(({ competition }) => competition) ?? [],
			),
		);
		// Four queries a year since 2011, the season of the content included.
		expect(file.provenance.queries).toHaveLength(64);
		for (const broken of [
			body.replace('"event":"worlds"', '"event":"cup"'),
			body.replace(/"titles":\[(\d+)/, '"titles":[99'),
			body.replace(/"titles":\[(\d+),/, '"titles":[$1,$1,'),
		]) {
			expect(broken).not.toBe(body);
			expect(() => parsePlayerHonours(broken)).toThrow();
		}
	});
});

test("the queries name no player and the cache keeps no disambiguator", async () => {
	await withCache(async (cacheDir) => {
		const asked: string[] = [];
		const client = new Client({
			cacheDir,
			sleep: async () => {},
			fetch: async (input) => {
				const query = new URL(String(input)).searchParams;
				asked.push(query.toString().replaceAll("+", " "));
				const fields = query.get("fields") ?? "";
				const player = {
					...{ Link: "Test (Private)", Page: "Other (Private)" },
					...(fields.includes("=Name") && { Name: "Nick (Private)" }),
				};
				return answer(fields.includes("=Link") ? [player] : []);
			},
		});
		const [year] = await acquireHonours(client, 2011);
		for (const [row] of [year?.played ?? [], year?.awards ?? []]) {
			expect(row?.Link).toMatch(/^Test~/);
			expect(row?.Page).toMatch(/^Other~/);
		}
		for (const name of await readdir(cacheDir))
			expect(await readFile(join(cacheDir, name), "utf8")).not.toContain(
				"Private",
			);
		expect(asked).toHaveLength(4);
		expect(decodeURIComponent(asked.join())).not.toMatch(
			/(?:Link|Player|AllName)\s*(?:=\s*['"]|IN)/,
		);
	});
});

test("R1, R4: the published honours match well-known facts", async () => {
	const file = parsePlayerHonours(
		await readFile(
			new URL(
				"../../packages/core/content/real/player-honours.json",
				import.meta.url,
			),
			"utf8",
		),
	);
	const titles = (id: string, event: string) =>
		(file.players.find(({ player }) => player === id)?.titles ?? [])
			.flatMap((index) => file.competitions[index] ?? [])
			.filter((title) => title.event === event)
			.map(({ year, name }) => (event === "league" ? name : year));
	expect(titles("Faker", "worlds")).toEqual([
		2013, 2015, 2016, 2023, 2024, 2025,
	]);
	expect(titles("Faker", "msi")).toEqual([2016, 2017]);
	expect(titles("Faker", "league")).toHaveLength(10);
	expect(titles("Caps", "worlds")).toEqual([]);
	expect(titles("Caps", "league").slice(0, 7)).toEqual([
		"EU LCS 2018 Spring",
		"EU LCS 2018 Summer",
		"LEC 2019 Spring",
		"LEC 2019 Summer",
		"LEC 2020 Spring",
		"LEC 2020 Summer",
		"LEC 2022 Spring",
	]);
	// T1's other bot laner of 2025 played no game of the Worlds that T1 won.
	expect(titles("Gumayusi", "worlds")).toEqual([2023, 2024, 2025]);
	expect(titles(smash, "worlds")).toEqual([]);
});
