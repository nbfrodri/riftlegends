import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Client } from "./client.ts";
import { teamResolver } from "./normalization.ts";
import { readTeams } from "./queries.ts";

// Leaguepedia on 2026-12-12 (#1485): the "Vivo Keyd Stars" page moved to
// "Keyd Stars" on 2026-12-04. Its TeamRedirects row lives on the new page
// (`_pageName`) and, like every row of that table, has an empty OtherName.
const tables: Record<string, Record<string, string>[]> = {
	Teams: [
		{ OverviewPage: "Keyd Stars", Name: "Keyd Stars", Short: "KST" },
		{ OverviewPage: "paiN Gaming", Name: "paiN Gaming", Short: "PNG" },
	],
	TeamRedirects: [
		{ AllName: "Keyd Stars", OtherName: "", _pageName: "Keyd Stars" },
		{ AllName: "Vivo Keyd Stars", OtherName: "", _pageName: "Keyd Stars" },
		{ AllName: "paiN Gaming", OtherName: "", _pageName: "paiN Gaming" },
	],
	TeamRenames: [
		{
			Date: "2026-12-04 00:00:00",
			OriginalName: "Vivo Keyd Stars",
			NewName: "Keyd Stars",
			IsSamePage: "Yes",
		},
	],
};

/** Answers `<field> IN (...)` Cargo queries with the requested field aliases. */
function cargo(url: URL) {
	const rows = tables[url.searchParams.get("tables") ?? ""] ?? [];
	const match = /^(\w+) IN \((.*)\)$/.exec(url.searchParams.get("where") ?? "");
	if (!match) throw new Error(`Unexpected query: ${url}`);
	const [, column = "", list = ""] = match;
	const values = new Set(
		[...list.matchAll(/'((?:[^']|'')*)'/g)].map(([, value = ""]) =>
			value.replaceAll("''", "'"),
		),
	);
	const fields = (url.searchParams.get("fields") ?? "")
		.split(",")
		.map((field) => field.split("="));
	return rows
		.filter((row) => values.has(row[column] ?? ""))
		.map((row) => ({
			title: Object.fromEntries(
				fields.map(([source = "", alias]) => [alias ?? source, row[source]]),
			),
		}));
}

let cacheDir: string;
beforeEach(async () => {
	cacheDir = await mkdtemp(join(tmpdir(), "rift-teams-"));
});
afterEach(async () => rm(cacheDir, { recursive: true, force: true }));

it("resolves a team whose page moved through the redirect stored on its new page", async () => {
	const fetch = vi.fn<typeof globalThis.fetch>(async (input) =>
		Response.json({ cargoquery: cargo(new URL(String(input))) }),
	);
	const client = new Client({
		cacheDir,
		fetch,
		now: () => 0,
		sleep: async () => {},
	});

	const source = await readTeams(client, ["Vivo Keyd Stars", "paiN Gaming"]);
	const { resolve } = teamResolver(source);

	expect(resolve("Vivo Keyd Stars")).toBe("Keyd Stars");
	expect(resolve("paiN Gaming")).toBe("paiN Gaming");
});
