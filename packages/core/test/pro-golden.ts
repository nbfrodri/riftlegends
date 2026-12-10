import { loadRealContent } from "../content/real";
import { proLines } from "../match/calibration/pro-crossings";
import type { GoldenCase } from "./golden";
import { type ProStat, proTable } from "./pro-table";

/** Integers only: expected wins and variance in thousandths. */
const plain = (stat: ProStat) => ({
	games: stat.games,
	wins: stat.wins,
	expected: Math.round(stat.expected * 1000),
	variance: Math.round(stat.variance * 1000),
});

/** One fact per row of plan 41, §3.3, then the pooled favoured side. */
export function proCrossingFacts(): object[] {
	const { lines, skipped } = proLines();
	const table = proTable(lines);
	const rows = [...table.rows].sort(([a], [b]) => (a < b ? -1 : 1));
	return [
		{ type: "games", classified: lines.length, skipped },
		...rows.map(([row, { all, primary }]) => ({
			type: "row",
			row,
			all: plain(all),
			primary: plain(primary),
		})),
		{ type: "pooled", ...plain(table.pooled) },
	];
}

/** The pro measure of plan 41 (P2): a data update regenerates it. */
export const proCrossingsGoldenCase: GoldenCase = {
	module: "pro-crossings",
	seed: 2026,
	content: () => loadRealContent().version,
	facts: proCrossingFacts,
};
