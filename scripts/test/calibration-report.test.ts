import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { COMEBACKS } from "../../packages/core/match/calibration/pro-bands";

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

const withPentakills = (counts: Record<string, [number, number, number]>) =>
	pools
		.map(
			(pool) => `## Pool ${pool} (4000 games)

| Band | Measured | Limit | Holds |
| --- | --- | --- | --- |
| K21 close, % of 1002 fights (pro 61.8) | 72.8 | within 12 pp | yes |

### K18 pentakills by role (counts)

| Pentakills | By the ADC | By the support |
| --- | --- | --- |
| ${(counts[pool] ?? [0, 0, 0]).join(" | ")} |
`,
		)
		.join("\n");

test("reads the K18 pentakill counts of each pool", () => {
	const result = run(
		["parse", sha, "0"],
		withPentakills({ control: [72, 35, 1] }),
	);
	expect(result.status, result.stderr).toBe(0);
	const block = JSON.parse(result.stdout);
	expect(block.pentakills.control).toEqual({ total: 72, bot: 35, support: 1 });
	expect(block.pentakills.real).toEqual({ total: 0, bot: 0, support: 0 });
});

test("judges the K18 shares on the pentakills of every block together (#1378)", () => {
	const dir = mkdtempSync(join(tmpdir(), "rift-calibration-"));
	try {
		const write = (
			name: string,
			block: number,
			control: [number, number, number],
		) => {
			const path = join(dir, name);
			writeFileSync(
				path,
				run(["parse", sha, String(block)], withPentakills({ control })).stdout,
			);
			return path;
		};
		// 35 of 72 alone misses 50 %; with the other blocks, 114 of 226 holds.
		const blocks = [
			write("0.json", 0, [72, 35, 1]),
			write("4000.json", 4000, [88, 41, 0]),
			write("8000.json", 8000, [66, 38, 2]),
		];
		const overlap = [...blocks, write("1.json", 1, [72, 35, 1])];
		expect(run(["render", ...overlap]).stderr).toContain("overlap");
		expect(
			run(["together", blocks.join(","), overlap.join(",")]).stderr,
		).toContain("overlap");
		const rendered = run(["render", ...blocks]);
		expect(rendered.status, rendered.stderr).toBe(0);
		expect(rendered.stdout).toContain(
			"## K18 pentakills by role, blocks 0, 4000, 8000",
		);
		expect(rendered.stdout).toContain(
			"| control | K18 share of the pentakills by the ADC | 0.504 of 226 | 0.5 to 0.9 | yes |",
		);
		expect(rendered.stdout).toContain(
			"| control | K18 share of the pentakills by the support | 0.013 of 226 | at most 0.05 | yes |",
		);
		const head = [
			write("h0.json", 0, [70, 30, 5]),
			write("h4000.json", 4000, [80, 38, 4]),
			write("h8000.json", 8000, [70, 35, 3]),
		];
		const diff = run(["together", blocks.join(","), head.join(",")]);
		expect(diff.status, diff.stderr).toBe(0);
		expect(diff.stdout).toContain(
			"| control | K18 share of the pentakills by the ADC | 0.504 of 226 (yes) | 0.468 of 220 (NO) |",
		);
		expect(diff.stdout).toContain(
			"| control | K18 share of the pentakills by the support | 0.013 of 226 (yes) | 0.055 of 220 (NO) |",
		);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

const withComebacks = (counts: Record<string, [number, number]>) =>
	pools
		.map(
			(pool) => `## Pool ${pool} (4000 games)

| Band | Measured | Limit | Holds |
| --- | --- | --- | --- |
| K21 close, % of 1002 fights (pro 61.8) | 72.8 | within 12 pp | yes |

### K4 comebacks from 3,000 down at 20 min (counts)

| Games | Comebacks |
| --- | --- |
| ${(counts[pool] ?? [100, 10]).join(" | ")} |

### Towers per 5 min (per game, sim / pro)

| From minute | Towers |
| --- | --- |
| 5 | 2 |
`,
		)
		.join("\n");

test("judges the K4 comebacks on the games of every block together", () => {
	const dir = mkdtempSync(join(tmpdir(), "rift-calibration-"));
	try {
		const write = (name: string, block: number, own: [number, number]) => {
			const parsed = run(
				["parse", sha, String(block)],
				withComebacks({ "real-champions": own }),
			);
			expect(parsed.status, parsed.stderr).toBe(0);
			expect(JSON.parse(parsed.stdout).comebacks).toMatchObject({
				control: { games: 100, comebacks: 10 },
				"real-champions": { games: own[0], comebacks: own[1] },
			});
			const path = join(dir, name);
			writeFileSync(path, parsed.stdout);
			return path;
		};
		// The middle block alone passes 15 %; the three together do not.
		const blocks = [
			write("0.json", 0, [1000, 140]),
			write("4000.json", 4000, [1000, 155]),
			write("8000.json", 8000, [1000, 140]),
		];
		const limit = `${COMEBACKS.min} to ${COMEBACKS.max}`;
		const rendered = run(["render", ...blocks]);
		expect(rendered.status, rendered.stderr).toBe(0);
		expect(rendered.stdout).toContain(
			"## K4 comebacks from 3,000 down at 20 min, blocks 0, 4000, 8000",
		);
		expect(rendered.stdout).toContain(
			`| real-champions | K4 comebacks, % | 14.50 of 3000 | ${limit} | yes |`,
		);
		expect(rendered.stdout).not.toContain("K18");
		const diff = (first: number) => {
			const head = [write("h.json", 0, [1000, first]), ...blocks.slice(1)];
			return run(["together", blocks.join(","), head.join(",")]).stdout;
		};
		const row = "| real-champions | K4 comebacks, % | 14.50 of 3000 (yes) |";
		expect(diff(155)).toContain(`${row} 15.00 of 3000 (yes) |`);
		expect(diff(156)).toContain(`${row} 15.03 of 3000 (NO) |`);
		const low = write("low.json", 0, [1000, 69]);
		expect(run(["render", low]).stdout).toContain(
			`| real-champions | K4 comebacks, % | 6.90 of 1000 | ${limit} | NO |`,
		);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("shows no joint verdict for a report from before its counts", () => {
	const result = run(["parse", sha, "0"], report);
	const dir = mkdtempSync(join(tmpdir(), "rift-calibration-"));
	try {
		const old = join(dir, "old.json");
		writeFileSync(old, result.stdout);
		const diff = run(["together", old, old]);
		expect(diff.status, diff.stderr).toBe(0);
		expect(diff.stdout).toContain(
			"| control | K18 share of the pentakills by the ADC | — | — |",
		);
		expect(diff.stdout).toContain("| control | K4 comebacks, % | — | — |");
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("judges the coach duels on the games of every block together (#2256)", () => {
	const dir = mkdtempSync(join(tmpdir(), "rift-calibration-"));
	try {
		const write = (name: string, block: number, strong: number) => {
			const path = join(dir, name);
			const duels = `
### Coach duels (counts)

| Games | Won by the strong coach | Won with the advice |
| --- | --- | --- |
| 13340 | ${strong} | 7000 |
`;
			const parsed = run(["parse", sha, String(block)], report + duels);
			expect(parsed.status, parsed.stderr).toBe(0);
			writeFileSync(path, parsed.stdout);
			return path;
		};
		// 7,000 of 13,340 alone misses 53 %; the three blocks together hold.
		const base = [
			write("0.json", 0, 7000),
			write("4000.json", 4000, 7200),
			write("8000.json", 8000, 7300),
		];
		const rendered = run(["render", ...base]);
		expect(rendered.status, rendered.stderr).toBe(0);
		expect(rendered.stdout).toContain("## Coach duels, blocks 0, 4000, 8000");
		const strong =
			"| real | Strong coach against an average one, % of games won";
		const advised =
			"| real | Good first advice against an average coach, % of games won";
		expect(rendered.stdout).toContain(
			`${strong} | 53.72 of 40020 | 53 to 55 | yes |`,
		);
		expect(rendered.stdout).toContain(
			`${advised} | 52.47 of 40020 | at least 52 | yes |`,
		);

		const old = join(dir, "old.json");
		writeFileSync(old, run(["parse", sha, "0"], report).stdout);
		const diff = run(["together", old, write("h.json", 0, 7400)]);
		expect(diff.status, diff.stderr).toBe(0);
		expect(diff.stdout).toContain(`${strong} | — | 55.47 of 13340 (NO) |`);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("rejects overlapping seed ranges before aggregation", () => {
	for (const offsets of ["0,1,2", "4000,1"]) {
		const result = run(["blocks", offsets]);
		expect(result.status).toBe(1);
		expect(result.stderr).toMatch(/overlap/);
	}
	expect(run(["blocks", "4001,1"]).stdout.trim()).toBe("[1,4001]");
});
