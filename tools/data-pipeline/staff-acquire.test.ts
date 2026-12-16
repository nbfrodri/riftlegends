import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { type CargoRow, Client } from "./client.ts";
import { person } from "./normalization.ts";
import {
	acquireStaff,
	parseStaffRoles,
	preserveStaffRoles,
	type StaffRolesFile,
	serializeStaffRoles,
} from "./staff-acquire.ts";

// Plan 29, D1, D3 and D4: the staff queries and the file they leave.

let dir: string;
beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "rift-staff-"));
});
afterEach(async () => rm(dir, { recursive: true, force: true }));

const disambiguated = "Synthetic Coach (Legal Name)";

test("the queries name tournaments, never people, and keep no legal names", async () => {
	const urls: URL[] = [];
	const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
		urls.push(new URL(String(input)));
		return Response.json({
			cargoquery: [{ title: { Link: disambiguated, Page: "LCK/Cup" } }],
		});
	});
	const client = new Client({ cacheDir: dir, fetch, sleep: async () => {} });
	const rows = await acquireStaff(client, ["LCK/Cup"], 2026);
	const tables = urls.map((url) => url.searchParams.get("tables"));
	expect(tables).toEqual(
		expect.arrayContaining([
			"TournamentPlayers",
			"TournamentPlayers=TP,RosterChanges=RC",
			expect.stringContaining("TournamentResults=TR"),
		]),
	);
	for (const url of urls) {
		expect(url.searchParams.get("where")).toContain("'LCK/Cup'");
		expect(url.toString()).not.toContain("Legal");
	}
	for (const list of Object.values(rows))
		expect(list.map((row: CargoRow) => row.Link)).toContain(
			person(disambiguated).id,
		);
	expect(JSON.stringify(rows)).not.toContain("Legal");
	// Titles, as the players' record: past seasons and main leagues only.
	const titles = urls
		.find((url) =>
			url.searchParams.get("tables")?.includes("TournamentResults"),
		)
		?.searchParams.get("where");
	expect(titles).toContain("T.Year < '2026'");
	expect(titles).toContain("'LoL Champions Korea'");
	expect(titles).toContain("'World Championship'");
	expect(titles).toMatch(/T\.League IN \(/);
	const calls = fetch.mock.calls.length;
	await acquireStaff(client, ["LCK/Cup"], 2026);
	expect(fetch).toHaveBeenCalledTimes(calls);
});

const file: StaffRolesFile = {
	provenance: {
		source: "Leaguepedia",
		domain: "lol.fandom.com",
		retrievedAt: "2026-12-01T00:00:00.000Z",
		licence: "CC BY-SA 3.0",
		attribution: "Leaguepedia",
		queries: [
			{ url: "https://lol.fandom.com/a", retrievedAt: "2026-12-01T00:00:00Z" },
		],
	},
	staff: [
		{
			id: "Ryu",
			name: "Ryu",
			team: "Gen.G",
			order: 1,
			role: { role: "headCoach" },
			since: 2014,
			titles: 2,
			internationalTitles: 0,
			nationality: "KR",
		},
	],
};

test("the file reads back what it wrote, one line per person", () => {
	const text = serializeStaffRoles(file);
	expect(parseStaffRoles(text)).toEqual(file);
	expect(text.split("\n").filter((line) => line.includes('"id"'))).toHaveLength(
		1,
	);
});

test("a file with an unknown role or field is refused", () => {
	const wrong = (staff: unknown) =>
		JSON.stringify({
			...file,
			staff: [{ ...file.staff[0], ...(staff as object) }],
		});
	expect(() => parseStaffRoles(wrong({ role: { role: "owner" } }))).toThrow();
	expect(() => parseStaffRoles(wrong({ link: disambiguated }))).toThrow();
});

test("new retrieval dates alone keep the published bytes (D3)", async () => {
	const path = join(dir, "staff-roles.json");
	const published = serializeStaffRoles(file);
	await writeFile(path, published);
	const later = {
		...file,
		provenance: {
			...file.provenance,
			retrievedAt: "2026-12-08T00:00:00.000Z",
			queries: [
				{
					url: "https://lol.fandom.com/a",
					retrievedAt: "2026-12-08T00:00:00Z",
				},
			],
		},
	};
	expect(await preserveStaffRoles(path, later)).toBe(published);
	const changed = { ...later, staff: [{ ...file.staff[0], order: 2 }] };
	expect(await preserveStaffRoles(path, changed as StaffRolesFile)).not.toBe(
		published,
	);
	expect(await readFile(path, "utf8")).toBe(published);
});
