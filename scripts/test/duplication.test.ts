import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";

// #1746: the duplicated lines only go down. The script reads jscpd's JSON
// report and compares its duplicated lines with the ceiling in
// quality-ratchets.json; above it fails, and below it asks to lower it.
const root = join(import.meta.dirname, "../..");
const script = join(root, "scripts/duplication.mjs");
const { duplicatedLines: ceiling } = JSON.parse(
	readFileSync(join(root, "quality-ratchets.json"), "utf8"),
);
let dir: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "rift-duplication-"));
});
afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

function judge(duplicatedLines: number) {
	const report = join(dir, "jscpd-report.json");
	writeFileSync(
		report,
		JSON.stringify({ statistics: { total: { duplicatedLines } } }),
	);
	return spawnSync(process.execPath, [script, "--report", report], {
		encoding: "utf8",
	});
}

test("the ceiling is a whole number of lines", () => {
	expect(Number.isInteger(ceiling)).toBe(true);
	expect(ceiling).toBeGreaterThanOrEqual(0);
});

test("passes at the ceiling", () => {
	const result = judge(ceiling);
	expect(result.status, result.stderr).toBe(0);
});

test("fails one line above the ceiling", () => {
	const result = judge(ceiling + 1);
	expect(result.status).toBe(1);
	expect(result.stderr).toContain(`${ceiling + 1} duplicated lines`);
	expect(result.stderr).toContain(`ceiling ${ceiling}`);
});

// At zero there is nothing left to lower.
test.skipIf(ceiling === 0)(
	"asks to lower the ceiling when there is less duplication",
	() => {
		const result = judge(ceiling - 1);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain(
			`lower duplicatedLines in quality-ratchets.json to ${ceiling - 1}`,
		);
	},
);

test("fails on a report without the total", () => {
	const report = join(dir, "jscpd-report.json");
	writeFileSync(report, "{}");
	const result = spawnSync(process.execPath, [script, "--report", report], {
		encoding: "utf8",
	});
	expect(result.status).toBe(2);
});
