import { test } from "vitest";
import { crossingGain, K9_ROWS } from "../match/calibration/crossings";
import { favouriteRow } from "../match/calibration/favourite";
import { lanePressureRow, pairsOf } from "../match/calibration/lane-pressure";
import {
	type Pairing,
	pairingCurve,
	powerBandRows,
} from "../match/calibration/power-curves";
import { formatPaceReport } from "../match/calibration/report";
import { sample } from "../match/calibration/scenarios";

const POOLS = ["control", "packaged", "real-champions", "real"] as const;
const GAMES = Number(process.env.CALIBRATION_GAMES ?? 1000);
const FROM = Number(process.env.CALIBRATION_FROM ?? 0);
const wanted = process.env.CALIBRATION_POOLS?.split(",");

// Run only by `pnpm calibrate:match` (config/vitest.calibration-match.config.ts); the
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
	// Same as the K15 test: 1,000 games per side, here from the block's seed.
	const curve = (pairing: Pairing) => pairingCurve(pairing, 1000, FROM);
	// K1 needs a favourite, so it plays its own games: as many as the block.
	const favourites = POOLS.map((pool) =>
		favouriteRow(pool, sample(GAMES, 10, pool, FROM)),
	);
	// K31 moves a few points: three pairs per game of the block tell it.
	const lane = lanePressureRow(pairsOf(3 * FROM, 3 * (FROM + GAMES)));
	const curves = powerBandRows({
		"early against mid": curve("early against mid"),
		"mid against late": curve("mid against late"),
		"early against late": curve("early against late"),
	});
	const told = [...curves, ...favourites, lane].map(
		(r) =>
			`| ${r.band} | ${r.measured} | ${r.limit} | ${r.holds ? "yes" : "NO"} |`,
	);
	process.stdout.write(
		[
			`\n## K9 identity crossings (${pairs} pairs per side)\n`,
			"| Band | Measured | Limit | Holds |",
			"| --- | --- | --- | --- |",
			...rows,
			// Same section: the workflow of the calibration reads its rows (#2005).
			...told,
			"",
		].join("\n"),
	);
});
