import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { Client } from "./client.ts";
import { acquireLegendStats } from "./legend-stats.ts";

test("L4–L5: grouped season totals, anonymous requests and reusable private cache", async () => {
	const cacheDir = await mkdtemp(join(tmpdir(), "legend-stats-"));
	const requests: URL[] = [];
	const client = new Client({
		cacheDir,
		fetch: async (input) => {
			requests.push(new URL(String(input)));
			return Response.json({
				cargoquery: [{ title: { Link: "Test (Private)", Games: "30" } }],
			});
		},
	});
	try {
		const args = [2018, ["LoL Champions Korea"]] as const;
		const rows = await acquireLegendStats(client, ...args);
		expect(rows[0]?.Link).toMatch(/^Test~[a-f0-9]{16}$/);
		expect(requests).toHaveLength(1);
		const params = requests[0]?.searchParams;
		expect(params?.get("group_by")).toContain("SP.Link");
		expect(params?.get("where")).toContain("2018");
		expect(params?.get("where")).not.toContain("Link");
		expect(params?.get("fields")).toContain("Champion");
		expect(
			await acquireLegendStats(
				new Client({ cacheDir, offline: true }),
				...args,
			),
		).toEqual(rows);
	} finally {
		await rm(cacheDir, { recursive: true, force: true });
	}
});
