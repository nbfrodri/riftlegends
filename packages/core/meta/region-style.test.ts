import type { RegionStyles } from "@rift-legends/contracts/region-styles";
import { describe, expect, it } from "vitest";
import { NEUTRAL_STYLE, regionStyleFor } from "./region-style";

const lck = {
	region: "LCK",
	games: 10,
	tempo: { killsPerMinute: 9000, secondsPerGame: 1900 },
	champions: [{ champion: "Bard", role: "support" as const, bias: 4000 }],
	identities: [{ identity: "siege" as const, share: 1000, bias: 2000 }],
	curve: { early: 0, mid: 0, late: 0 },
};
const styles: RegionStyles = {
	provenance: {
		source: "Leaguepedia",
		licence: "CC BY-SA 3.0",
		attribution: "Leaguepedia",
		retrievedAt: "2026-11-25T19:42:06.569Z",
		season: 2026,
		files: ["lck.json"],
	},
	regionCap: 10000,
	priorGames: 20,
	tempoThreshold: 1000,
	leagues: { LCK: "LCK", "LCK CL": "LCK" },
	regions: [lck],
};

describe("M15 inheritance", () => {
	it("a league uses its own style", () => {
		expect(regionStyleFor(styles, "LCK")).toBe(lck);
	});

	it("a second division uses the style of its region", () => {
		expect(regionStyleFor(styles, "LCK CL")).toBe(lck);
	});

	it("fictional content, an unknown league or a team without one are neutral", () => {
		expect(regionStyleFor(undefined, "LCK")).toBe(NEUTRAL_STYLE);
		expect(regionStyleFor(styles, "Fictional League")).toBe(NEUTRAL_STYLE);
		expect(regionStyleFor(styles, undefined)).toBe(NEUTRAL_STYLE);
		expect(NEUTRAL_STYLE).toMatchObject({
			champions: [],
			identities: [],
			curve: { early: 0, mid: 0, late: 0 },
		});
	});
});
