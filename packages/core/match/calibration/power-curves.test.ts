import { describe, expect, it } from "vitest";
import { lazy } from "../../test/lazy";
import {
	fadeCost,
	K15,
	longerWins,
	type Pairing,
	pairingCurve,
} from "./power-curves";

// K15 (plan 08, #354): early, mid and late compositions are all viable, the
// early ones win shorter games, and they pay for a window they did not use.
// 1,000 games per side: the plan asks for 300, where a rate has a standard
// error of 2 pp and the seeds decide it.

const PER_SIDE = 1000;
const curveOf = (pairing: Pairing) =>
	lazy(() => pairingCurve(pairing, PER_SIDE));
const CURVES = {
	"early against mid": curveOf("early against mid"),
	"mid against late": curveOf("mid against late"),
	"early against late": curveOf("early against late"),
};

describe("K15 · power curves and early fade", () => {
	it.each(Object.entries(CURVES))(
		"%s: each composition wins 45 to 55 %",
		(_, curve) => {
			const { winRate } = curve();
			expect(winRate).toBeGreaterThanOrEqual(K15.wins.min);
			expect(winRate).toBeLessThanOrEqual(K15.wins.max);
		},
		600_000,
	);

	it("the median early win is at least 2 minutes shorter than the late one", () => {
		expect(longerWins(CURVES["early against late"]())).toBeGreaterThanOrEqual(
			K15.minutes,
		);
	}, 600_000);

	it.each(["early against mid", "early against late"] as const)(
		"%s: not converted at 20:00, the fade costs 5 points of wins or more",
		(pairing) => {
			const curve = CURVES[pairing]();
			expect(curve.unconverted.games).toBeGreaterThan(200);
			expect(fadeCost(curve)).toBeGreaterThanOrEqual(K15.fade);
		},
		600_000,
	);
});
