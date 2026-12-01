import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { season } from "../../../../packages/core/competition/season.fixtures";
import { realSeason } from "../../../../packages/core/competition/season-replay.fixtures";
import { measureSeason, type SizeReport } from "./season-size.fixtures";

// Plan 13, D5 (#720): how many bytes a season leaves in a career's SQLite,
// with every fact or without the timeline (`match.event`, decision P3), and
// what saving the whole state costs per command. The real year is skipped by
// default: run it with
//   RIFT_BENCH=1 pnpm exec vitest run --project desktop season-size.bench --maxWorkers=1
// The budgets are plan 13's (section "Medidas"). Saving the whole state as one
// row misses its budget today (p95 96 ms on 29-11): plan 13 splits the state
// into tables (issue 8) until this bench passes.

const MB = 1024 * 1024;
/** Career file of a real year with compact facts (decision P3, option C). */
const COMPACT_YEAR_BUDGET = 64 * MB;
/** Serializing and writing the state with the command's facts (plan 13). */
const SAVE_P95_BUDGET_MS = 50;

const dirs: string[] = [];
const scratch = () => {
	const dir = mkdtempSync(join(tmpdir(), "rift-size-"));
	dirs.push(dir);
	return dir;
};
afterEach(() => {
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true });
});

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
const percentile = (values: readonly number[], p: number) => {
	const sorted = [...values].sort((a, b) => a - b);
	return (
		sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0
	);
};

test("measures every series of a small season, with and without its timeline", () => {
	const report = measureSeason(season, scratch());

	expect(report.series.length).toBeGreaterThan(0);
	expect(report.days).toBeGreaterThan(0);
	for (const series of report.series) {
		expect(series.games).toBeGreaterThan(0);
		expect(series.timeline).toBeGreaterThan(0);
		expect(series.compact).toBeGreaterThan(0);
	}
	const { all, compact } = report.facts;
	expect(compact.bytes).toBeLessThan(all.bytes);
	expect(all.bytes - compact.bytes).toBe(
		sum(report.series.map((s) => s.timeline)),
	);
	expect(all.rows).toBeGreaterThan(compact.rows);
	expect(report.byType["match.event"]).toBe(all.bytes - compact.bytes);
	expect(compact.file).toBeLessThan(all.file);
	expect(report.saves).toHaveLength(report.commands);
	expect(report.state.bytes).toBeGreaterThan(0);
});

const print = (report: SizeReport) => {
	const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;
	const mb = (bytes: number) => `${(bytes / MB).toFixed(1)} MB`;
	const games = sum(report.series.map((s) => s.games));
	const n = report.series.length;
	const { all, compact } = report.facts;
	const ms = (pick: (save: SizeReport["saves"][number]) => number) => {
		const values = report.saves.map(pick);
		return `median ${percentile(values, 0.5).toFixed(1)} ms, p95 ${percentile(values, 0.95).toFixed(1)} ms, worst ${Math.max(...values).toFixed(1)} ms`;
	};
	const types = Object.entries(report.byType)
		.sort(([, a], [, b]) => b - a)
		.map(([type, bytes]) => `  ${type}: ${mb(bytes)}`);
	console.log(
		[
			`season sizes: ${report.days} days, ${report.commands} commands, ${n} series, ${games} games`,
			`facts with timeline: ${mb(all.bytes)} (${all.rows} rows, gzip ${mb(all.gzip)}, file ${mb(all.file)}); per series ${kb(all.bytes / n)}, per game ${kb(all.bytes / games)}`,
			`facts without timeline: ${mb(compact.bytes)} (${compact.rows} rows, gzip ${mb(compact.gzip)}, file ${mb(compact.file)}); per series ${kb(sum(report.series.map((s) => s.compact)) / n)}, per game ${kb(sum(report.series.map((s) => s.compact)) / games)}, worst series ${kb(Math.max(...report.series.map((s) => s.compact)))}`,
			`state at the end: ${mb(report.state.bytes)} (content copy ${mb(report.state.content)})`,
			`serialize state: ${ms((s) => s.serialize)}`,
			`save with timeline: ${ms((s) => s.serialize + s.all)}`,
			`save without timeline: ${ms((s) => s.serialize + s.compact)}`,
			"bytes by fact type:",
			...types,
		].join("\n"),
	);
};

test.skipIf(!process.env.RIFT_BENCH)(
	"a real season fits the size and save budgets",
	() => {
		const report = measureSeason(realSeason(9), scratch());
		print(report);
		expect(report.series.length).toBeGreaterThan(500);
		expect(report.facts.compact.file).toBeLessThan(COMPACT_YEAR_BUDGET);
		expect(
			percentile(
				report.saves.map((s) => s.serialize + s.compact),
				0.95,
			),
		).toBeLessThan(SAVE_P95_BUDGET_MS);
	},
	3_600_000,
);
