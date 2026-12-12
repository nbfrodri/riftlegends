/**
 * How `season-size.bench` judges the save budget (#1416). The career it plays
 * is deterministic, so every round does the same work; what changes between
 * rounds is the machine (other processes, the runner's disk). The bench plays
 * several rounds and judges the median round's p95: one noisy round does not
 * decide, but a slow save that shows up in most rounds still fails.
 */

/** Nearest-rank percentile, as the benches have always read it. */
export function percentile(values: readonly number[], p: number): number {
	const sorted = [...values].sort((a, b) => a - b);
	return (
		sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0
	);
}

export interface RoundsVerdict {
	/** The p95 of each round, in the order they ran. */
	readonly rounds: readonly number[];
	/** The median of those p95s (the slower middle one with an even count). */
	readonly judged: number;
	/** Whether the judged p95 is under the budget. */
	readonly fits: boolean;
}

/** Judges the p95 of several rounds of the same saves against a budget. */
export function judgeRounds(
	rounds: readonly (readonly number[])[],
	budgetMs: number,
): RoundsVerdict {
	if (rounds.length === 0 || rounds.some((round) => round.length === 0))
		throw new Error("Every round needs at least one save");
	const p95s = rounds.map((round) => percentile(round, 0.95));
	const judged = percentile(p95s, 0.5);
	return { rounds: p95s, judged, fits: judged < budgetMs };
}
