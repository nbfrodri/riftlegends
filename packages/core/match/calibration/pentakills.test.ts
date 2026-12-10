import type { Role } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { lazy } from "../../test/lazy";
import { pentakillRoles } from "./pentakills";
import { sample } from "./scenarios";

// K18 (plan 08): who scores the pentakills. With about 70 pentakills in 4,000
// games, the ADC's share has a standard error of about 6 points, so the seeds
// decided its verdict around 0.5 (#1197: 0.486 in the control pool against
// 0.529 on main, and main itself gave 0.452 on seeds 4,000 to 7,999). The
// shares are measured on 12,000 games, the three calibration blocks, approved
// by the user (10-12), as the step-edge P10 bands of K6 (#905). The limits do
// not change; the pentakills per game stay in calibration.test.ts.

const POOLS = ["control", "packaged", "real-champions", "real"] as const;

describe("pentakillRoles", () => {
	// Played when the file loads, like the 1,000 games of calibration.test.ts:
	// 600 games take seconds on a loaded runner.
	const fromSample = sample(300, 0, "real", 0).flatMap((g) =>
		g.streaks.filter((s) => s.count === 5).map((s) => s.role),
	);
	const fromRoles = pentakillRoles(300, "real", 0);

	it("reads the same pentakills as the calibration sample", () => {
		expect(fromRoles).toEqual(fromSample);
	});
});

describe.each(POOLS)("K18 · pentakills by role with the %s pool", (pool) => {
	const roles = lazy(() => pentakillRoles(12_000, pool));
	const share = (role: Role) =>
		roles().filter((r) => r === role).length / roles().length;

	it("mostly the ADC: 50–90 % of the pentakills (12,000 games)", () => {
		expect(share("bot"), `measured ${share("bot")}`).toBeGreaterThanOrEqual(
			0.5,
		);
		expect(share("bot"), `measured ${share("bot")}`).toBeLessThanOrEqual(0.9);
	}, 600_000);

	it("the support almost never: at most 5 % (12,000 games)", () => {
		expect(
			share("support"),
			`measured ${share("support")}`,
		).toBeLessThanOrEqual(0.05);
	}, 600_000);
});
