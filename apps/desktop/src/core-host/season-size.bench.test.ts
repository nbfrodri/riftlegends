import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { season } from "../../../../packages/core/competition/season.fixtures";
import { realSeason } from "../../../../packages/core/competition/season-replay.fixtures";
import {
	measureCareer,
	measureSeason,
	type SizeReport,
} from "./season-size.fixtures";

// Plan 13, D5 (#720): how many bytes a season leaves in a career's SQLite,
// with the compact facts of its AI series (decision P3, #726), and what saving
// the whole state costs per command. The real year is skipped by
// default: run it with
//   RIFT_BENCH=1 pnpm exec vitest run --project desktop season-size.bench --maxWorkers=1 --silent=false
// The budgets are plan 13's (section "Medidas"). Saving the whole state as one
// row missed the save budget (p95 96 ms on 29-11), so the series records are
// rows of their own, written once (#727).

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

test("measures every series of a small season, without its timeline", () => {
	const report = measureSeason(season, scratch());

	expect(report.series.length).toBeGreaterThan(0);
	expect(report.days).toBeGreaterThan(0);
	for (const series of report.series) {
		expect(series.games).toBeGreaterThan(0);
		expect(series.bytes).toBeGreaterThan(0);
	}
	expect(report.byType["match.event"]).toBeUndefined();
	expect(report.byType["match.ended"]).toBeGreaterThan(0);
	expect(report.facts.rows).toBeGreaterThan(0);
	expect(report.facts.file).toBeGreaterThan(0);
	expect(report.saves).toHaveLength(report.commands);
	expect(report.state.bytes).toBeGreaterThan(0);
	expect(report.state.series).toBeGreaterThan(0);
});

const print = (report: SizeReport) => {
	const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;
	const mb = (bytes: number) => `${(bytes / MB).toFixed(1)} MB`;
	const games = sum(report.series.map((s) => s.games));
	const n = report.series.length;
	const { facts } = report;
	const bytes = sum(report.series.map((s) => s.bytes));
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
			`facts: ${mb(facts.bytes)} (${facts.rows} rows, gzip ${mb(facts.gzip)}, file ${mb(facts.file)}); per series ${kb(bytes / n)}, per game ${kb(bytes / games)}, worst series ${kb(Math.max(...report.series.map((s) => s.bytes)))}`,
			`state at the end: ${mb(report.state.bytes)}, series rows ${mb(report.state.series)} (content copy ${mb(report.state.content)})`,
			`serialize state: ${ms((s) => s.serialize)}`,
			`save: ${ms((s) => s.serialize + s.write)}`,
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
		expect(report.facts.file).toBeLessThan(COMPACT_YEAR_BUDGET);
		expect(
			percentile(
				report.saves.map((s) => s.serialize + s.write),
				0.95,
			),
		).toBeLessThan(SAVE_P95_BUDGET_MS);
	},
	3_600_000,
);

// #729, follow-up of #727: the bench above plays whole days; the app plays
// them in batches of two series, and the user drafts command by command. Each
// kind of save must fit the same budget.
test.skipIf(!process.env.RIFT_BENCH)(
	"a real career fits the save budget mid-day and in each draft command",
	() => {
		const saves = measureCareer("T1", 9, scratch());
		const kinds = [...new Set(saves.map(({ kind }) => kind))];
		const lines = kinds.map((kind) => {
			const of = saves.filter((save) => save.kind === kind);
			const ms = of.map((save) => save.serialize + save.write);
			const p95 = (pick: (save: (typeof of)[number]) => number) =>
				percentile(of.map(pick), 0.95).toFixed(1);
			return {
				kind,
				p95: percentile(ms, 0.95),
				line: `save ${kind}: ${ms.length} commands, median ${percentile(ms, 0.5).toFixed(1)} ms, p95 ${percentile(ms, 0.95).toFixed(1)} ms (serialize ${p95((save) => save.serialize)}, write ${p95((save) => save.write)}), worst ${Math.max(...ms).toFixed(1)} ms`,
			};
		});
		console.log(lines.map(({ line }) => line).join("\n"));
		expect(kinds).toEqual(
			expect.arrayContaining(["draft", "mid-day", "day", "series"]),
		);
		for (const { p95 } of lines) expect(p95).toBeLessThan(SAVE_P95_BUDGET_MS);
	},
	3_600_000,
);
