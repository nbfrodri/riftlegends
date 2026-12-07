import { describe, expect, it } from "vitest";
import { realTimelinesSchema } from "../draft/real-timelines";

const band = { taken: 4, more: 2, fewer: 1, moreBp: 5000, fewerBp: 2500 };
const file = {
	provenance: {
		source: "Leaguepedia",
		domain: "lol.fandom.com",
		licence: "CC BY-SA 3.0",
		attribution: "x",
		season: 2026,
	},
	games: { LCK: 3 },
	bands: {
		k19: { baron: band, inhibitor: band, tower: band },
		k20: [
			{ margin: "1", fights: 2, converted: 1, bp: 5000 },
			{ margin: "2", fights: 2, converted: 1, bp: 5000 },
			{ margin: "3+", fights: 2, converted: 2, bp: 10000 },
		],
		k21: {
			lateFights: { fights: 2, closed: 1, bp: 5000 },
			nexus: { games: 2, threeOrMore: 1, bp: 5000 },
		},
		k22: { deaths: 10, p10: 12, p50: 30, p90: 50 },
		k35: {
			firstDragon: { games: 3, p10: 330, p50: 420, p90: 600 },
			firstBaron: { games: 2, p10: 1250, p50: 1300, p90: 1700 },
			soul: { games: 1, bp: 3333 },
			elder: { games: 0, bp: 0 },
		},
		k38: {
			games: 3,
			fewer: { games: 1, bp: 3333 },
			fewWinners: { games: 0, bp: 0 },
			untouchedLosers: { games: 1, bp: 3333 },
		},
	},
	pace: {
		gold: {
			minutes: [
				{
					minute: 5,
					games: 3,
					team: { p10: 2400, p50: 2500, p90: 2600 },
					winner: { p10: 2500, p50: 2550, p90: 2600 },
					loser: { p10: 2400, p50: 2450, p90: 2500 },
				},
			],
			end: {
				games: 3,
				team: { p10: 50000, p50: 60000, p90: 70000 },
				winner: { p10: 60000, p50: 65000, p90: 70000 },
				loser: { p10: 50000, p50: 55000, p90: 60000 },
			},
		},
		spans: [
			{ from: 0, towers100: 5, inhibitors100: 0 },
			{ from: 5, towers100: 50, inhibitors100: 0 },
		],
		towers: {
			games: 3,
			perGame: { games: 3, p10: 9, p50: 12, p90: 15 },
			winner100: 910,
			loser100: 270,
		},
		firstTower: { games: 3, p10: 770, p50: 946, p90: 1100 },
		firstInhibitor: { games: 3, p10: 1480, p50: 1819, p90: 2200 },
		winnerInhibitorToEnd: { games: 3, p10: 0, p50: 42, p90: 306 },
	},
	levelCurve: {
		top: [10, 20],
		jungle: [10, 20],
		mid: [10, 20],
		bot: [10, 20],
		support: [10, 20],
	},
};

describe("realTimelinesSchema", () => {
	it("accepts aggregates", () => {
		expect(realTimelinesSchema.parse(file)).toEqual(file);
	});
	it("requires the same number of minutes for every role", () => {
		expect(() =>
			realTimelinesSchema.parse({
				...file,
				levelCurve: { ...file.levelCurve, top: [10] },
			}),
		).toThrow();
	});
	it("rejects levels outside 1 to 20 and basis points above 10000", () => {
		expect(() =>
			realTimelinesSchema.parse({
				...file,
				levelCurve: { ...file.levelCurve, top: [10, 210] },
			}),
		).toThrow();
		expect(() =>
			realTimelinesSchema.parse({
				...file,
				bands: { ...file.bands, k22: { ...file.bands.k22, p50: -1 } },
			}),
		).toThrow();
	});
	it("requires K35 and rejects a share above 100 %", () => {
		const { k35, ...older } = file.bands;
		expect(() =>
			realTimelinesSchema.parse({ ...file, bands: older }),
		).toThrow();
		expect(() =>
			realTimelinesSchema.parse({
				...file,
				bands: {
					...file.bands,
					k35: { ...k35, soul: { games: 1, bp: 10_001 } },
				},
			}),
		).toThrow();
	});
	it("requires K38 and rejects a share above 100 %", () => {
		const { k38, ...older } = file.bands;
		expect(() =>
			realTimelinesSchema.parse({ ...file, bands: older }),
		).toThrow();
		expect(() =>
			realTimelinesSchema.parse({
				...file,
				bands: {
					...file.bands,
					k38: { ...k38, fewer: { games: 1, bp: 10_001 } },
				},
			}),
		).toThrow();
	});
	it("requires the pace aggregates and rejects per-game gold", () => {
		const { pace, ...older } = file;
		expect(() => realTimelinesSchema.parse(older)).toThrow();
		expect(() =>
			realTimelinesSchema.parse({
				...file,
				pace: { ...pace, gold: { ...pace.gold, perGame: [[1, 2]] } },
			}),
		).toThrow();
		expect(() =>
			realTimelinesSchema.parse({
				...file,
				pace: { ...pace, firstTower: { ...pace.firstTower, p50: -1 } },
			}),
		).toThrow();
	});
	it("rejects LPL, which has no timelines", () => {
		expect(() =>
			realTimelinesSchema.parse({ ...file, games: { LPL: 3 } }),
		).toThrow();
	});
});
