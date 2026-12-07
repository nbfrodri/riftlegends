import { test } from "vitest";
import { formatPaceReport } from "../match/calibration/report";
import { sample } from "../match/calibration/scenarios";

const POOLS = ["control", "packaged", "real-champions", "real"] as const;
const GAMES = Number(process.env.CALIBRATION_GAMES ?? 1000);
const wanted = process.env.CALIBRATION_POOLS?.split(",");

// Run only by `pnpm calibrate:match` (vitest.calibration-match.config.ts); the
// name does not match `*.test.ts`. Plays the calibration seeds (0 to
// CALIBRATION_GAMES - 1, balanced sides) of each pool and prints the bands of
// plan 38 §4 and the pace against the pro. It changes nothing (#1114).
test("report the match calibration bands and the pace against the pro", {
	timeout: 3_600_000,
}, () => {
	for (const pool of POOLS) {
		if (wanted && !wanted.includes(pool)) continue;
		process.stdout.write(
			`\n${formatPaceReport(pool, sample(GAMES, 0, pool))}\n`,
		);
	}
});
