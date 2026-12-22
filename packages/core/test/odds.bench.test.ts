import { cpuUsage } from "node:process";
import { ROLES } from "@rift-legends/contracts";
import { expect, test } from "vitest";
import { startSeasonSeries } from "../competition/season-series";
import { loadRealContent } from "../content";
import { indexContent } from "../content/content-index";
import { aiStep } from "../draft/ai-step";
import type { SeriesState } from "../draft/series";
import { finalOdds, gameOdds, type Odds, seriesOdds } from "../odds/estimate";

// Cost of a win probability in the real pool (plan 37, W6): the series before
// it starts and a game before and after its draft, in CPU time. Skipped by
// default: run it with
//   RIFT_BENCH=1 pnpm exec vitest run --project core odds.bench

/**
 * CPU limit of each estimate: about three times what it took on a busy
 * i7-1185G7 (#1656).
 */
const BUDGET_MS = {
	bo5: 50_000,
	bo3: 21_000,
	bo1: 9_000,
	beforeDraft: 10_000,
	afterDraft: 6_000,
};

function realSeries(bestOf: 1 | 3 | 5): SeriesState {
	const { draft: content, match } = loadRealContent();
	const { rosters } = indexContent(content);
	const [first, second] = match.teams
		.filter(
			({ id, league }) =>
				league === "LCK" && rosters.get(id)?.size === ROLES.length,
		)
		.map(({ id }) => id);
	if (!first || !second) throw new Error("no real series");
	const started = startSeasonSeries(
		{ content, match },
		{ id: "bench", teams: [first, second], round: 1, bestOf, priority: first },
		1,
		{ fearless: "hard", stage: "regular" },
	);
	if (!started.ok) throw new Error(started.error.code);
	return started.state;
}

function drafted(state: SeriesState): SeriesState {
	let current = state;
	while (current.phase !== "result") {
		const step = aiStep(current);
		if (!step.ok) throw new Error(step.error.code);
		current = step.state;
	}
	return current;
}

test.skipIf(!process.env.RIFT_BENCH)(
	"a win probability is estimated within the budget",
	() => {
		const measure = (
			name: keyof typeof BUDGET_MS,
			estimate: () => Iterable<Odds>,
		) => {
			const before = cpuUsage();
			const { samples, games, series, game } = finalOdds(estimate());
			const { user, system } = cpuUsage(before);
			const ms = Math.round((user + system) / 1000);
			console.log(
				`odds ${name}: ${ms} ms CPU, ${samples} samples, ${games} games, series ${series}, game ${game}`,
			);
			expect(ms, name).toBeLessThan(BUDGET_MS[name]);
		};
		for (const bestOf of [5, 3, 1] as const) {
			measure(`bo${bestOf}`, () => seriesOdds(realSeries(bestOf), "bench"));
		}
		const played = drafted(realSeries(5));
		measure("beforeDraft", () => gameOdds(played, "bench", "beforeDraft"));
		measure("afterDraft", () => gameOdds(played, "bench", "afterDraft"));
	},
	600_000,
);
