import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openCareer } from "@rift-legends/persistence";
import { afterEach, expect, test } from "vitest";
import { season } from "../../../../packages/core/competition/season.fixtures";
import { realSeason } from "../../../../packages/core/competition/season-replay.fixtures";
import {
	judgeTime,
	percentile,
} from "../../../../packages/persistence/test/disk-probe";
import { judgeRounds } from "./save-p95.fixtures";
import {
	type CareerSave,
	measureCareer,
	measureGrowth,
	measureSeason,
	type SaveKind,
	type SizeReport,
} from "./season-size.fixtures";

// Plan 13, D5 (#720): how many bytes a season leaves in a career's SQLite,
// with the compact facts of its AI series (decision P3, #726), and what saving
// the whole state costs per command. The real year is skipped by
// default: run it with
//   RIFT_BENCH=1 pnpm exec vitest run --project desktop season-size.bench --maxWorkers=1 --silent=false
// The budgets are plan 13's (section "Medidas"). Saving the whole state as one
// row missed the save budget (p95 96 ms on 29-11), so the series records are
// rows of their own, written once (#727). The save budget is judged on the
// median p95 of SAVE_ROUNDS rounds of the same deterministic year, so one
// noisy round on a shared disk does not decide it (#1416).

const MB = 1024 * 1024;
/** Career file of a real year with compact facts (decision P3, option C). */
const COMPACT_YEAR_BUDGET = 64 * MB;
/** Serializing and writing the state with the command's facts (plan 13). */
const SAVE_P95_BUDGET_MS = 50;
/**
 * How much of a career may change per command, p95 (`CareerSave.bytes`),
 * judged on every run whatever the disk (#2050). It varies a little between
 * runs, as the batches adapt to the machine. It is not what the file gets:
 * `save-pages.test.ts` counts that on every PR.
 */
const SAVE_P95_BUDGET_BYTES: Record<SaveKind, number> = {
	draft: 64 * 1024,
	"mid-day": 1 * MB,
	day: 1 * MB,
	series: 1.5 * MB,
};
/** Rounds of the same career behind each save verdict (#1416). */
const SAVE_ROUNDS = 3;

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
const rounds = <T>(play: () => T): T[] =>
	Array.from({ length: SAVE_ROUNDS }, play);
/** The p95 of the disk alone in the median round, as the saves are judged. */
const diskOf = (rounds: readonly { readonly disk: readonly number[] }[]) =>
	percentile(
		rounds.map(({ disk }) => percentile(disk, 0.95)),
		0.5,
	);
/**
 * What the real season saw of the disk. It writes without pause, so it shows a
 * slow disk that the career, mostly small draft commands, may not: 1.0 and
 * 1.2 ms where the season saw 4.5 and 4.3.
 */
let seasonDisk = 0;
const verdictLine = (label: string, verdict: ReturnType<typeof judgeRounds>) =>
	`${label}: p95 by round ${verdict.rounds.map((ms) => ms.toFixed(1)).join(", ")} ms; judged (median) ${verdict.judged.toFixed(1)} ms, budget ${SAVE_P95_BUDGET_MS} ms`;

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

test("chains seasons in one file: it grows, every fact is kept and tables add up", () => {
	const report = measureGrowth(
		(n) => ({ ...season, seed: 10 + n }),
		2,
		scratch(),
	);

	expect(report.seasons).toHaveLength(2);
	const [first, second] = report.seasons;
	if (!first || !second) throw new Error("two seasons");
	expect(second.file).toBeGreaterThan(first.file);
	expect(second.rows).toBeGreaterThan(first.rows);
	expect(second.tables.facts).toBeGreaterThan(first.tables.facts ?? 0);
	expect(second.tables.series).toBeGreaterThan(first.tables.series ?? 0);
	expect(second.tables.state).toBeGreaterThan(0);
	expect(second.copy).toBeGreaterThan(first.copy);
	expect(second.copy).toBeLessThan(second.file);
	expect(second.openMs).toBeGreaterThan(0);
	expect(second.saveP95).toBeGreaterThan(0);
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
	({ skip }) => {
		const reports = rounds(() => measureSeason(realSeason(9), scratch()));
		const [report] = reports;
		if (!report) throw new Error("one round at least");
		print(report);
		const verdict = judgeRounds(
			reports.map(({ saves }) => saves.map((s) => s.serialize + s.write)),
			SAVE_P95_BUDGET_MS,
		);
		const line = verdictLine("save", verdict);
		const disk = diskOf(reports);
		seasonDisk = disk;
		console.log(`${line}; disk alone p95 ${disk.toFixed(1)} ms`);
		expect(report.series.length).toBeGreaterThan(500);
		expect(report.facts.file).toBeLessThan(COMPACT_YEAR_BUDGET);
		judgeTime({ label: line, fits: verdict.fits, disk, skip });
	},
	3_600_000,
);

/**
 * #1824: a save serializes the user's whole series in play, though it writes
 * only what changes (#2050). Only told, by games finished in a Bo5: its
 * commands are already among those judged, and with four games there are few.
 */
function reportBo5s(careers: readonly (readonly CareerSave[])[]) {
	for (const games of [1, 2, 3, 4]) {
		const of = careers.map((saves) =>
			saves.filter(({ bo5Games }) => bo5Games === games),
		);
		const all = of.flat();
		// No Bo5 of the user's goes that far in some versions of the simulation.
		if (all.length === 0) continue;
		const verdict = judgeRounds(
			of.map((saves) => saves.map((save) => save.serialize + save.write)),
			SAVE_P95_BUDGET_MS,
		);
		const median = (pick: (save: CareerSave) => number) =>
			percentile(all.map(pick), 0.5);
		const mb = (bytes: number) => (bytes / MB).toFixed(2);
		console.log(
			[
				`save after ${games} games of a Bo5: ${of.map((saves) => saves.length).join(", ")} commands, median ${median((save) => save.serialize + save.write).toFixed(1)} ms (serialize ${median((save) => save.serialize).toFixed(1)}, write ${median((save) => save.write).toFixed(1)}), ${mb(median((save) => save.bytes))} MB of changed pages per command, at most ${mb(Math.max(...all.map((save) => save.bytes)))} MB`,
				verdictLine(`save after ${games} games of a Bo5`, verdict),
			].join("\n"),
		);
	}
}

// #729, follow-up of #727: the bench above plays whole days; the app plays
// them in adaptive batches, and the user drafts command by command. Each
// kind of save must fit the same budget.
test.skipIf(!process.env.RIFT_BENCH)(
	"a real career fits the save budget mid-day and in each draft command",
	({ skip }) => {
		const measured = rounds(() => {
			const dir = scratch();
			const career = measureCareer("T1", 9, dir);
			const path = join(dir, "career.sqlite");
			// Force the same rebuild as opening a career with an older cache (plan 27).
			const db = new DatabaseSync(path);
			db.exec("UPDATE projections_meta SET version = 0");
			db.close();
			const start = performance.now();
			const reopened = openCareer(path);
			const elapsed = performance.now() - start;
			reopened.close();
			console.log(`open and rebuild projections: ${elapsed.toFixed(1)} ms`);
			return career;
		});
		const careers = measured.map(({ saves }) => saves);
		const [first] = careers;
		if (!first) throw new Error("one round at least");
		const kinds = [...new Set(first.map(({ kind }) => kind))];
		const verdicts = kinds.map((kind) => {
			const of = careers.map((saves) =>
				saves.filter((save) => save.kind === kind),
			);
			const firstOf = of[0] ?? [];
			const ms = firstOf.map((save) => save.serialize + save.write);
			const bytes = firstOf.map((save) => save.bytes);
			const kb = (size: number) => (size / 1024).toFixed(0);
			const p95 = (pick: (save: (typeof firstOf)[number]) => number) =>
				percentile(firstOf.map(pick), 0.95).toFixed(1);
			const verdict = judgeRounds(
				of.map((saves) => saves.map((save) => save.serialize + save.write)),
				SAVE_P95_BUDGET_MS,
			);
			console.log(
				[
					`save ${kind}, first round: ${ms.length} commands, median ${percentile(ms, 0.5).toFixed(1)} ms, p95 ${percentile(ms, 0.95).toFixed(1)} ms (serialize ${p95((save) => save.serialize)}, write ${p95((save) => save.write)}), worst ${Math.max(...ms).toFixed(1)} ms`,
					`save ${kind}, changed pages of the state, facts and series per command: median ${kb(percentile(bytes, 0.5))} KB, p95 ${kb(percentile(bytes, 0.95))} KB`,
					verdictLine(`save ${kind}`, verdict),
				].join("\n"),
			);
			return {
				kind,
				line: verdictLine(`save ${kind}`, verdict),
				verdict,
				bytes: percentile(bytes, 0.95),
			};
		});
		reportBo5s(careers);
		expect(kinds).toEqual(
			expect.arrayContaining(["draft", "mid-day", "day", "series"]),
		);
		for (const { kind, bytes } of verdicts)
			expect(bytes, `bytes of save ${kind}`).toBeLessThan(
				SAVE_P95_BUDGET_BYTES[kind],
			);
		const own = diskOf(measured);
		const disk = Math.max(own, seasonDisk);
		console.log(
			`career: disk alone p95 ${own.toFixed(1)} ms, and ${seasonDisk.toFixed(1)} ms in the season; judged with ${disk.toFixed(1)} ms`,
		);
		const over = verdicts.filter(({ verdict }) => !verdict.fits);
		judgeTime({
			label: over.map(({ line }) => line).join("; "),
			fits: over.length === 0,
			disk,
			skip,
		});
	},
	3_600_000,
);

// #982: how a career file grows over several seasons. Closed seasons stay whole
// (#1452), so each one adds at most what a year may take: the same seeds give
// the same file, whatever the runner. Seasons are
// real years with seeds 9 to 13, chained in one file (the core cannot chain
// them before Phase 6). Backups hold up to 5 copies: 3 monthly, the one before
// restoring and the one before migrating.
const GROWTH_SEASONS = 5;
const BACKUP_COPIES = 5;

test.skipIf(!process.env.RIFT_BENCH)(
	"reports how a career file grows over five real seasons",
	() => {
		const { seasons } = measureGrowth(
			(n) => realSeason(8 + n),
			GROWTH_SEASONS,
			scratch(),
		);
		const mb = (bytes: number) => (bytes / MB).toFixed(1);
		const names = [...new Set(seasons.flatMap((s) => Object.keys(s.tables)))];
		console.log(
			[
				`career growth, ${GROWTH_SEASONS} real seasons AI against AI (seeds 9 to ${8 + GROWTH_SEASONS})`,
				"season | file MB | fact rows | " +
					names.map((name) => `${name} MB`).join(" | ") +
					` | backups MB (x${BACKUP_COPIES}) | save p95 ms | open ms`,
				...seasons.map(
					(s) =>
						`${s.season} | ${mb(s.file)} | ${s.rows} | ` +
						names.map((name) => mb(s.tables[name] ?? 0)).join(" | ") +
						` | ${mb(s.copy * BACKUP_COPIES)} | ${s.saveP95.toFixed(1)} | ${s.openMs.toFixed(0)}`,
				),
			].join("\n"),
		);
		expect(seasons).toHaveLength(GROWTH_SEASONS);
		for (const [i, point] of seasons.entries()) {
			const added = point.file - (seasons[i - 1]?.file ?? 0);
			expect(added).toBeGreaterThan(0);
			expect(added).toBeLessThan(COMPACT_YEAR_BUDGET);
		}
	},
	3_600_000,
);
