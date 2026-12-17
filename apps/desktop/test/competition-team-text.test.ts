import { createI18n } from "@rift-legends/i18n";
import { describe, expect, it } from "vitest";
import {
	average,
	dpmOf,
	kdaRatio,
	whereText,
	winPercent,
} from "../src/renderer/competition/team/team-text";

// Plan 31, U8: a series of the team page names its competition and its stage
// with the real names of the format (#597), in the UI language.

const overview = {
	competitions: [
		{
			id: "LCK",
			stages: [
				{
					stage: "cup-groups",
					name: { split: "winter" as const, stage: "groupA" },
				},
			],
		},
	],
};

describe("where a series of the team page was played", () => {
	it("uses the stage name of the format, in Spanish", async () => {
		const i18n = await createI18n("es-ES");
		expect(
			whereText(i18n.t, overview, { competition: "LCK", stage: "cup-groups" }),
		).toBe("LCK, Winter Split, Grupo A");
	});

	it("falls back to the stage id as a title", async () => {
		const i18n = await createI18n("en-US");
		expect(
			whereText(i18n.t, overview, { competition: "LCK", stage: "playoffs" }),
		).toBe("LCK, Playoffs");
	});
});

describe("dpmOf", () => {
	it("is the damage to champions per minute, rounded", () => {
		expect(dpmOf({ damage: 10_000, seconds: 1_800 })).toBe(333);
		expect(dpmOf({ damage: 10_250, seconds: 1_800 })).toBe(342);
	});

	it("is null without seconds played, with no division", () => {
		expect(dpmOf({ damage: 0, seconds: 0 })).toBeNull();
	});
});

describe("per-game averages of the team page (#1077)", () => {
	it("divides the season total by the games, rounded half up", () => {
		expect(average(10, 4, "en-US")).toBe("2.5");
		expect(average(7, 3, "en-US")).toBe("2.3");
		expect(average(8, 3, "en-US")).toBe("2.7");
		expect(average(1, 3, "en-US", 2)).toBe("0.33");
		expect(average(0, 5, "en-US")).toBe("0.0");
	});

	it("uses the decimal separator of the language", () => {
		expect(average(7, 3, "es-ES")).toBe("2,3");
	});

	it("says nothing before the first game", () => {
		expect(average(0, 0, "en-US")).toBeNull();
	});

	it("gives the share of games won as a whole number", () => {
		expect(winPercent(2, 1)).toBe(67);
		expect(winPercent(1, 1)).toBe(50);
		expect(winPercent(0, 3)).toBe(0);
		expect(winPercent(0, 0)).toBeNull();
	});
});

describe("KDA of a total as one ratio (#1729)", () => {
	it("is (kills + assists) per death with one decimal, in the language", () => {
		const total = { kills: 30, deaths: 6, assists: 30 };
		expect(kdaRatio(total, "en-US")).toBe("10.0");
		expect(kdaRatio(total, "es-ES")).toBe("10,0");
		expect(kdaRatio({ kills: 9, deaths: 2, assists: 14 }, "en-US")).toBe(
			"11.5",
		);
	});

	it("without deaths is kills plus assists, never a division by zero", () => {
		expect(kdaRatio({ kills: 9, deaths: 0, assists: 3 }, "en-US")).toBe(
			"12.0",
		);
	});
});
