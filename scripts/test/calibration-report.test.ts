import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

const script = join(import.meta.dirname, "../calibration-report.mjs");
const sha = "a".repeat(40);
const pools = ["control", "packaged", "real-champions", "real"];
const report = pools
	.map(
		(pool) => `## Pool ${pool} (4000 games)

| Band | Measured | Limit | Holds |
| --- | --- | --- | --- |
| K21 close, % of 1002 fights (pro 61.8) | 72.8 | within 12 pp | yes |

### Gold per team
| 20 | 4000 | 10 | 11 |
`,
	)
	.join("\n");

function run(args: string[], input?: string) {
	const dir = mkdtempSync(join(tmpdir(), "rift-calibration-input-"));
	try {
		if (input !== undefined) {
			const path = join(dir, "run.log");
			writeFileSync(path, input);
			args = [...args, path];
		}
		return spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

test("exports the band table of each pool and rejects an incomplete block", () => {
	const result = run(["parse", sha, "0"], report);
	expect(result.status, result.stderr).toBe(0);
	const block = JSON.parse(result.stdout);
	expect(block).toEqual({
		sha,
		block: 0,
		pools: Object.fromEntries(
			pools.map((pool) => [
				pool,
				[
					{
						band: "K21 close, % of 1002 fights (pro 61.8)",
						measured: "72.8",
						limit: "within 12 pp",
						holds: true,
					},
				],
			]),
		),
	});
	const partial = run(["parse", sha, "0"], report.split("## Pool real (")[0]);
	expect(partial.status).toBe(1);
	expect(partial.stderr).toContain("Missing band rows for pool real");
});

test("compares the same band when the number of qualifying fights changes", () => {
	const dir = mkdtempSync(join(tmpdir(), "rift-calibration-"));
	try {
		const base = join(dir, "base.json");
		const head = join(dir, "head.json");
		writeFileSync(base, run(["parse", sha, "0"], report).stdout);
		writeFileSync(
			head,
			run(
				["parse", "b".repeat(40), "0"],
				report
					.replaceAll("1002 fights", "999 fights")
					.replaceAll("72.8", "75.0")
					.replaceAll("| yes |", "| NO |"),
			).stdout,
		);
		const result = run(["diff", base, head]);
		expect(result.status, result.stderr).toBe(0);
		expect(result.stdout).toContain(
			"| real | K21 close, % (pro 61.8) | 72.8 (yes) | 75.0 (NO) |",
		);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("keeps the paired K9 measurements separate from the four match pools", () => {
	const result = run(
		["parse", sha, "4000"],
		`${report}
## K9 identity crossings (300 pairs per side)

| Band | Measured | Limit | Holds |
| --- | --- | --- | --- |
| K9 engage over poke | -0.17 | 0 to 10 pp | NO |
`,
	);
	expect(result.status, result.stderr).toBe(0);
	expect(JSON.parse(result.stdout).crossings).toEqual([
		{
			band: "K9 engage over poke",
			measured: "-0.17",
			limit: "0 to 10 pp",
			holds: false,
		},
	]);
});
