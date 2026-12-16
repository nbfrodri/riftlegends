import { PLAYER_STATS, type PlayerStatKey } from "@rift-legends/contracts";
import { describe, expect, test } from "vitest";
import {
	formatStat,
	STAT_GROUPS,
	STAT_RADAR_AXES,
} from "../src/renderer/database/stat-format";

// How the screens show the pro stats of plan 42 (§3.4, §3.7).

describe("formatStat", () => {
	test("shows each scale as its own unit: whole, tenths, hundredths and shares", () => {
		expect(formatStat("gd10", 1234, "en-US")).toBe("+1,234");
		expect(formatStat("gpm", 4123, "en-US")).toBe("412.3");
		expect(formatStat("kda", 30, "en-US")).toBe("3.0");
		expect(formatStat("wpm", 45, "en-US")).toBe("0.45");
		expect(formatStat("soloKills", 12, "en-US")).toBe("12");
		expect(formatStat("goldShare", 2345, "en-US")).toBe("23.5%");
	});

	test("follows the language: decimal comma and a space before % in Spanish", () => {
		expect(formatStat("gpm", 4123, "es-ES")).toBe("412,3");
		expect(formatStat("goldShare", 2345, "es-ES")).toBe("23,5 %");
	});

	test("the lane differences carry their sign, the rest none (§3.7)", () => {
		expect(formatStat("gd15", 312, "en-US")).toBe("+312");
		expect(formatStat("gd15", -45, "en-US")).toBe("-45");
		expect(formatStat("csd15", -15, "en-US")).toBe("-1.5");
		expect(formatStat("xpd10", 0, "en-US")).toBe("0");
		expect(formatStat("dpm", 5000, "en-US")).toBe("500.0");
	});

	test("a figure that is not there is a dash, never a made-up 0", () => {
		expect(formatStat("gd15", null, "en-US")).toBe("—");
		expect(formatStat("goldShare", null, "es-ES")).toBe("—");
	});
});

describe("STAT_GROUPS", () => {
	test("show every player stat once, solo kills per game only in the tooltip", () => {
		const shown = STAT_GROUPS.flatMap(([, stats]) => stats);
		expect(new Set(shown).size).toBe(shown.length);
		expect([...shown].sort()).toEqual(
			(Object.keys(PLAYER_STATS) as PlayerStatKey[])
				.filter((stat) => stat !== "soloKillsPerGame")
				.sort(),
		);
	});

	test("keep each group to six columns, so the leaders fit at 1280×720", () => {
		for (const [, stats] of STAT_GROUPS)
			expect(stats.length).toBeLessThanOrEqual(6);
	});
});

test("the radar has the six axes the user chose (P5)", () => {
	expect(STAT_RADAR_AXES).toEqual([
		["lane", "gd15"],
		["farming", "cspm"],
		["damage", "dpm"],
		["participation", "killParticipation"],
		["survival", "deathShare"],
		["vision", "vspm"],
	]);
});
