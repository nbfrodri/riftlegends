import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";

const script = join(import.meta.dirname, "../mutation-score.mjs");
let dir: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "rift-mutation-score-"));
});
afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

// A Stryker JSON report with the given statuses, all in one file.
function report(shard: string, statuses: Record<string, number>) {
	const mutants = Object.entries(statuses).flatMap(([status, count]) =>
		Array.from({ length: count }, () => ({ status })),
	);
	writeFileSync(
		join(dir, `core-${shard}.json`),
		JSON.stringify({ files: { [`packages/core/${shard}.ts`]: { mutants } } }),
	);
}

function run(...args: string[]) {
	return spawnSync(process.execPath, [script, dir, ...args], {
		encoding: "utf8",
	});
}

test("scores the core as one scope across its shards and passes at the break", () => {
	// 7 + 3 detected of 14 valid in the first, 4 of 6 in the second: 14 of 20.
	report("a", { Killed: 7, Timeout: 3, Survived: 2, NoCoverage: 2 });
	report("b", { Killed: 4, Survived: 2, RuntimeError: 5, Ignored: 1 });
	const result = run("a,b");
	expect(result.status, result.stderr).toBe(0);
	expect(result.stdout).toContain("| core-a | 71.43 % | 10 | 2 | 2 |");
	expect(result.stdout).toContain("| core-b | 66.67 % | 4 | 2 | 0 |");
	expect(result.stdout).toContain("| **core** | **70.00 %** | 14 | 4 | 2 |");
});

test("fails below the break of config/stryker.config.json even when every shard ran", () => {
	report("a", { Killed: 69, Survived: 31 });
	const result = run("a");
	expect(result.status).toBe(1);
	expect(result.stderr).toContain("69.00 % is under the break of 70 %");
});

test("fails when a shard has no report, so a cancelled shard never passes", () => {
	report("a", { Killed: 10 });
	const result = run("a,b");
	expect(result.status).toBe(1);
	expect(result.stderr).toContain("no report for core-b");
});

test("a partial run only reports: the core score needs every shard", () => {
	report("a", { Killed: 1, NoCoverage: 9 });
	const result = run("a", "--report-only");
	expect(result.status, result.stderr).toBe(0);
	expect(result.stdout).toContain("| **core** | **10.00 %** | 1 | 0 | 9 |");
	expect(result.stdout).toContain("partial run");
});

test("each requested shard needs valid mutants even in report-only mode", () => {
	report("a", { Killed: 1 });
	report("b", {});
	report("c", { RuntimeError: 2, CompileError: 1 });
	for (const args of [["b"], ["a,b"], ["a,c", "--report-only"]]) {
		const result = run(...args);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain("no valid mutants for core-");
	}
});
