import { test } from "vitest";
import { crossingGain, K9_ROWS } from "../match/calibration/crossings";
import { formatPaceReport } from "../match/calibration/report";
import { sample } from "../match/calibration/scenarios";

const POOLS = ["control", "packaged", "real-champions", "real"] as const;
const GAMES = Number(process.env.CALIBRATION_GAMES ?? 1000);
const FROM = Number(process.env.CALIBRATION_FROM ?? 0);
const wanted = process.env.CALIBRATION_POOLS?.split(",");

// Run only by `pnpm calibrate:match` (vitest.calibration-match.config.ts); the
// name does not match `*.test.ts`. Plays the calibration seeds starting at
// CALIBRATION_FROM (default 0, balanced sides) and prints the bands of
// plan 38 §4 and the pace against the pro. It changes nothing (#1114).
test("report the match calibration bands and the pace against the pro", {
	timeout: 3_600_000,
}, () => {
	for (const pool of POOLS) {
		if (wanted && !wanted.includes(pool)) continue;
		process.stdout.write(
			`\n${formatPaceReport(pool, sample(GAMES, 0, pool, FROM))}\n`,
		);
	}
	if (process.env.CALIBRATION_K9 !== "1") return;
	// Match the paired K9 test: 300 pairs per favoured side and a 0–10 pp gain.
	const pairs = 300;
	const rows = K9_ROWS.map((entry) => {
		const gain = crossingGain(entry, pairs, FROM);
		const holds = gain >= 0 && gain <= 10 ? "yes" : "NO";
		return `| K9 ${entry.name} | ${gain.toFixed(2)} | 0 to 10 pp | ${holds} |`;
	});
	process.stdout.write(
		[
			`\n## K9 identity crossings (${pairs} pairs per side)\n`,
			"| Band | Measured | Limit | Holds |",
			"| --- | --- | --- | --- |",
			...rows,
			"",
		].join("\n"),
	);
});
