import { cpuUsage } from "node:process";
import { SOLOQ_REGIONS } from "@rift-legends/contracts";
import { expect, test } from "vitest";
import { reportTime } from "../../../scripts/bench-time";
import { careerCore } from "../career/career.fixtures";
import { weekOf } from "../career/weeks";
import { daysInYear } from "../competition/calendar-windows";
import {
	realSeason,
	replaySeason,
} from "../competition/season-replay.fixtures";
import { cpuProbe, judgeSeason, NORMAL_CPU_MS } from "./cpu-probe";

// Benchmark of plan 12's budget: an AI-vs-AI year of the real exhibition season
// (six leagues and three international events) in <= 60 s on the user's
// machine (#584). Skipped by default: run it with
//   RIFT_BENCH=1 pnpm exec vitest run --project core season-year.bench
// It reports CPU time, which is what stays comparable on a busy machine; set
// RIFT_BENCH_BUDGET_MS to make it fail above a budget (bench.yml sets 60000).

test.skipIf(!process.env.RIFT_BENCH)(
	"a whole real season plays within the budget",
	({ skip }) => {
		const first = cpuProbe();
		const before = cpuUsage();
		const started = performance.now();
		const dayMs: number[] = [];
		let dayStarted = started;
		const season = realSeason(9);
		const { played } = replaySeason(season, undefined, {
			onDay: () => {
				const now = performance.now();
				dayMs.push(now - dayStarted);
				dayStarted = now;
			},
		});
		dayMs.sort((a, b) => a - b);
		const cpu = cpuUsage(before);
		const cpuMs = Math.round((cpu.user + cpu.system) / 1000);
		const wall = Math.round(performance.now() - started);
		const last = cpuProbe();
		expect(last.score).toBe(first.score);
		const figures = `CPU reference before/after: ${first.ms.toFixed(1)}/${last.ms.toFixed(1)} ms, baseline ${NORMAL_CPU_MS} ms`;
		console.log(figures);
		console.log(
			`season year: ${played} days, ${cpuMs} ms CPU, ${wall} ms wall; per day median ${Math.round(dayMs[dayMs.length >> 1] ?? 0)} ms, worst ${Math.round(dayMs.at(-1) ?? 0)} ms`,
		);
		expect(played).toBeGreaterThan(100);

		// Q6: count only the weekly queries, not creation of the career.
		const game = careerCore();
		game.send("career.create", { team: "T1", seed: 9 });
		const { year } = season;
		const lastWeek = weekOf(year, daysInYear(year) - 1);
		const start = cpuUsage();
		for (let week = 0; week <= lastWeek; week++) {
			for (const region of SOLOQ_REGIONS)
				game.query("career.soloq", { region, week });
		}
		const { user, system } = cpuUsage(start);
		const percent = (100 * (user + system)) / (cpu.user + cpu.system);
		console.log(`SoloQ: ${percent.toFixed(2)}% of season CPU`);
		expect(percent).toBeLessThanOrEqual(2);

		const budget = Number(process.env.RIFT_BENCH_BUDGET_MS);
		if (budget) {
			reportTime({
				label: `season year: ${cpuMs} ms CPU, budget ${budget} ms`,
				verdict: judgeSeason(cpuMs, budget, first.ms, last.ms),
				reason: "the CPU is slow",
				figures,
				skip,
			});
		}
	},
	3_600_000,
);
