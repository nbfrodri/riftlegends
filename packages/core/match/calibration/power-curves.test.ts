import { describe, expect, it } from "vitest";
import { lazy } from "../../test/lazy";
import { powerCurve } from "./power-curves";

// K15 (plan 08, #354): early, mid and late compositions are all viable, the
// early ones win shorter games, and they pay for a window they did not use.
// 1,000 games per side: the plan asks for 300, where a rate has a standard
// error of 2 pp and the seeds decide it.

const PER_SIDE = 1000;
const PAIRINGS = {
	"early against mid": lazy(() => powerCurve("early", "mid", PER_SIDE)),
	"mid against late": lazy(() => powerCurve("mid", "late", PER_SIDE)),
	"early against late": lazy(() => powerCurve("early", "late", PER_SIDE)),
};

describe("K15 · power curves and early fade", () => {
	it.each(Object.entries(PAIRINGS))(
		"%s: each composition wins 45 to 55 %",
		(_, curve) => {
			const { winRate } = curve();
			expect(winRate).toBeGreaterThanOrEqual(45);
			expect(winRate).toBeLessThanOrEqual(55);
		},
		600_000,
	);

	it("the median early win is at least 2 minutes shorter than the late one", () => {
		const { minutes } = PAIRINGS["early against late"]();
		expect(minutes.rival - minutes.own).toBeGreaterThanOrEqual(2);
	}, 600_000);

	it.each(["early against mid", "early against late"] as const)(
		"%s: not converted at 20:00, the fade costs 5 points of wins or more",
		(pairing) => {
			const { games, faded, unfaded } = PAIRINGS[pairing]().unconverted;
			expect(games).toBeGreaterThan(200);
			expect(unfaded - faded).toBeGreaterThanOrEqual(5);
		},
		600_000,
	);
});
