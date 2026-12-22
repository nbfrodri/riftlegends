import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Client } from "./client.ts";
import {
	acquireContractEnds,
	buildContractEnds,
	lastSeason,
	writeContractEnds,
} from "./contract-ends.ts";
import { person } from "./normalization.ts";

// Plan 30, C3 (#1609): the last season of each real contract on Leaguepedia.

let dir: string;
beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "rift-contracts-"));
});
afterEach(async () => rm(dir, { recursive: true, force: true }));

const disambiguated = "Synthetic Mid (Legal Name)";

test.each([
	["2027-11-15", null, 2027],
	["2028-01-31", null, 2027],
	["2028-02-01", null, 2028],
	[null, "Day After Worlds 2027", 2027],
	["", "2027 Season End", 2027],
	[null, "2028-01-31", 2027],
	[null, "January 2028", 2027],
	[null, "Unknown", undefined],
	[null, null, undefined],
])("an end on %s or %s is the season %s", (End, Text, season) => {
	expect(lastSeason({ End, Text })).toBe(season);
});

const row = (Link: string, Team: string, End: string) => ({
	Link,
	Team,
	End,
	Text: null,
});

const people = [
	{ id: "Mid", team: "Alpha" },
	{ id: "Rookie", team: "Alpha Academy" },
	{ id: "Free", team: "Alpha" },
];

const context = {
	season: 2026,
	redirects: [
		{ AllName: "Old Alpha", Page: "Alpha" },
		{ AllName: "Elsewhere", Page: "Beta" },
	],
	academies: [{ club: "Alpha", academy: "Alpha Academy" }],
};

const ends = (rows: ReturnType<typeof row>[]) =>
	buildContractEnds(people, { ...context, rows });

test("the latest contract with the team counts, under any of its names", () => {
	expect(
		ends([
			row("Mid", "alpha", "2026-11-16"),
			row("mid", "Old Alpha", "2028-11-20"),
			row("Mid", "Beta", "2029-11-19"),
		]),
	).toEqual([{ id: "Mid", team: "Alpha", untilSeason: 2028 }]);
});

test("a contract with the club serves its academy, but the team's own goes first", () => {
	expect(ends([row("Rookie", "Alpha", "2027-11-15")])).toEqual([
		{ id: "Rookie", team: "Alpha Academy", untilSeason: 2027 },
	]);
	expect(
		ends([
			row("Rookie", "Alpha", "2028-11-15"),
			row("Rookie", "Alpha Academy", "2026-11-15"),
		]),
	).toEqual([{ id: "Rookie", team: "Alpha Academy", untilSeason: 2026 }]);
});

test("expired, undated and other teams' contracts give no end", () => {
	expect(
		ends([
			row("Mid", "Alpha", "2025-11-15"),
			row("Free", "Beta", "2027-11-15"),
			row("Stranger", "Alpha", "2027-11-15"),
			{ Link: "Mid", Team: "Alpha", End: "", Text: null } as never,
		]),
	).toEqual([]);
});

const fakeFetch = () =>
	vi.fn<typeof globalThis.fetch>(async (input) => {
		const table = new URL(String(input)).searchParams.get("tables");
		const title =
			table === "TeamRedirects"
				? { AllName: "Old Alpha", Page: "Alpha" }
				: row(disambiguated, "Old Alpha", "2027-11-15");
		return Response.json({ cargoquery: [{ title }] });
	});

test("the queries name teams, never people, and the cache keeps no legal names", async () => {
	const fetch = fakeFetch();
	const client = new Client({ cacheDir: dir, fetch, sleep: async () => {} });
	const { rows } = await acquireContractEnds(client, ["Alpha"], 2026);
	expect(rows.map(({ Link }) => Link)).toEqual([person(disambiguated).id]);
	expect(JSON.stringify(rows)).not.toContain("Legal");
	const where = fetch.mock.calls.map(([url]) =>
		new URL(String(url)).searchParams.get("where"),
	);
	expect(where.join(" ")).toContain("IsRemoval='0'");
	expect(where.join(" ")).not.toContain("Synthetic");
});

test("same bytes without network, and new retrieval dates alone keep them", async () => {
	const id = person(disambiguated).id;
	const write = (name: string, rows: unknown) =>
		writeFile(join(dir, name), JSON.stringify(rows));
	await write("players.json", [{ id, team: "Alpha" }]);
	await write("second-division-players.json", []);
	await write("staff.json", []);
	await write("second-division-staff.json", []);
	await write("academies.json", []);
	const cacheDir = join(dir, "cache");
	const path = join(dir, "contract-ends.json");
	const options = { cacheDir, outputDir: dir, sleep: async () => {} };
	expect(
		await writeContractEnds({ ...options, fetch: fakeFetch() }, 2026),
	).toEqual({ players: 1, staff: 0, people: 1 });
	const published = await readFile(path, "utf8");
	expect(JSON.parse(published)).toMatchObject({
		provenance: { source: "Leaguepedia", licence: "CC BY-SA 3.0" },
		players: [{ id, team: "Alpha", untilSeason: 2027 }],
		staff: [],
	});
	await writeContractEnds({ ...options, offline: true }, 2026);
	expect(await readFile(path, "utf8")).toBe(published);

	const older = published.replaceAll(
		/"retrievedAt":"[^"]*"/g,
		'"retrievedAt":"2026-12-01T00:00:00.000Z"',
	);
	await writeFile(path, older);
	await writeContractEnds({ ...options, offline: true }, 2026);
	expect(await readFile(path, "utf8")).toBe(older);
});

test("an empty answer or a sharp drop is refused and keeps the published file", async () => {
	const ids = ["Ana", "Ben", "Cid", "Dan"];
	const team = "Alpha";
	const write = (name: string, rows: unknown) =>
		writeFile(join(dir, name), JSON.stringify(rows));
	await write(
		"players.json",
		ids.map((id) => ({ id, team })),
	);
	for (const name of [
		"second-division-players.json",
		"staff.json",
		"second-division-staff.json",
		"academies.json",
	])
		await write(name, []);
	const path = join(dir, "contract-ends.json");
	const refresh = (name: string, known: readonly string[], season = 2026) =>
		writeContractEnds(
			{
				cacheDir: join(dir, name),
				outputDir: dir,
				sleep: async () => {},
				fetch: async (input) => {
					const table = new URL(String(input)).searchParams.get("tables");
					const rows =
						table === "Contracts"
							? known.map((id) => row(id, team, "2026-11-15"))
							: [];
					return Response.json({
						cargoquery: rows.map((title) => ({ title })),
					});
				},
			},
			season,
		);
	await expect(refresh("first", [])).rejects.toThrow("no contracts");
	await refresh("full", ids);
	const published = await readFile(path, "utf8");
	await expect(refresh("empty", [])).rejects.toThrow("no contracts");
	await expect(refresh("one", ["Ana"])).rejects.toThrow("1 of 4 players");
	expect(await readFile(path, "utf8")).toBe(published);
	// Half may go, and contracts that ended before the season do not count.
	expect(await refresh("half", ["Ana", "Ben"])).toMatchObject({ players: 2 });
	await writeFile(path, published);
	expect(await refresh("next", ["Ana"], 2027)).toMatchObject({ players: 0 });
});
