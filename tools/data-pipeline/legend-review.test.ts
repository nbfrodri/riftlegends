import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { Client } from "./client.ts";
import { acquireSurvey } from "./legend-queries.ts";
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
});
test("two players tied at 25 enter together; a regional appearance or a play-in cannot break the threshold", () => {
	const rows = ["A", "B", "C", "D"].flatMap((Link, i) => [
		{ Link, Birthdate: "1995", LastYear: "2016", ToWildrift: "0" },
		...["2013", "2014", "2015", "2016"].map((Year) => ({
			Link,
			Year,
			K: "1",
			Games: "30",
			League: "LoL Champions Korea",
		})),
		...["2013", "2014"].map((Year) => ({
			Link,
			Year,
			Page: `${Year} Season World Championship`,
			League: worlds,
			Place: "1",
		})),
		{
			Link,
			Year: "2016",
			League: worlds,
			K: "1",
			Pages: i < 2 ? main : i === 2 ? regional : `${main}/Play-In`,
		},
		{ Link, Year: "2016", League: worlds, K: "1", Pages: regional },
	]);
	const result = selection(rows, new Map(), 2026);
	expect(result.players.map((p) => [p.id, p.points])).toEqual([
		["A", 25],
		["B", 25],
	]);
	expect(result.players[0]?.history.at(-1)?.internationalEvents).toBe(1);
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
			expect(urls.some((p) => p.get("tables")?.includes(table))).toBe(true);
		expect(
			urls.every((p) => p.has("group_by") && !p.toString().includes("Private")),
		).toBe(true);
		expect(urls.some((p) => p.get("where")?.includes("2014"))).toBe(true);
		expect(rows.some((r) => r.Link?.startsWith("Test~"))).toBe(true);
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
])("reject malformed legend %j", async (change) => {
	const file = JSON.parse(await readFile(url, "utf8"));
	const p = file.players[0];
	if ("lanes" in change) p.attributes.lanes = change.lanes;
	else Object.assign(p, change);
	expect(() => parseLegends(JSON.stringify(file))).toThrow(
		"Invalid legends roster",
	);
});
