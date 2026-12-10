import { expect, test } from "vitest";
import { turretPosition, zoneAt } from "./timeline-zones.ts";

test.each([
	// Positions of real 2026 kills and plates (Riot map units, blue base at 0,0).
	[13702, 4787, "lane-bot"],
	[10504, 1029, "lane-bot"],
	[981, 10441, "lane-top"],
	[4318, 13875, "lane-top"],
	[5846, 6396, "lane-mid"],
	[8955, 8510, "lane-mid"],
	[9866, 4414, "dragon-pit"],
	[5007, 10471, "baron-pit"],
	[1550, 1660, "base-blue"],
	[13200, 13250, "base-red"],
	// The river runs from the baron pit to the dragon pit.
	[7400, 7400, "lane-mid"],
	[6500, 8300, "river"],
	// Blue's jungle is below the river, red's above; top is above mid.
	[3500, 7800, "jungle-blue-top"],
	[7800, 3500, "jungle-blue-bot"],
	[7000, 11000, "jungle-red-top"],
	[11000, 7000, "jungle-red-bot"],
] as const)("(%i, %i) is in %s", (x, y, zone) => {
	expect(zoneAt(x, y)).toBe(zone);
});

test("each lane turret sits in its lane, on its team's half of the map", () => {
	for (const team of [100, 200] as const)
		for (const lane of ["top", "mid", "bot"] as const)
			for (const tier of [1, 2] as const) {
				const [x, y] = turretPosition(team, lane, tier);
				expect(zoneAt(x, y)).toBe(`lane-${lane}`);
				expect(x + y < 14_800).toBe(team === 100);
			}
});
