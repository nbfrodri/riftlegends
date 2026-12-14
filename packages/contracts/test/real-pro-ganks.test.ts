import { describe, expect, it } from "vitest";
import { realProGanksSchema } from "../draft/real-pro-ganks";

const gankTrades = {
	score: [
		[1785, 321, 74, 15, 2, 1],
		[320, 131, 33, 14, 9, 0],
		[69, 43, 15, 3, 1, 0],
		[12, 11, 8, 1, 0, 0],
		[5, 1, 1, 0, 0, 0],
	],
	victims: [
		[10, 40, 12, 15, 20],
		[15, 90, 30, 30, 37],
		[30, 173, 42, 149, 200],
	],
	gankers: [
		[60, 70, 25, 30, 34],
		[40, 75, 72, 32, 40],
		[43, 120, 30, 100, 150],
	],
	zones: [495, 191, 19, 40, 66],
};

const file = {
	provenance: {
		source: "Leaguepedia",
		domain: "lol.fandom.com",
		licence: "CC BY-SA 3.0",
		attribution: "x",
		season: 2026,
	},
	games: { LCK: 3 },
	gankTrades,
};

describe("realProGanksSchema", () => {
	it("accepts the gank moments, their roles by lane and where they fell", () => {
		expect(realProGanksSchema.parse(file)).toEqual(file);
	});
	it("keeps the gank moments in five rows of six scores (#1535)", () => {
		expect(() =>
			realProGanksSchema.parse({
				...file,
				gankTrades: {
					...gankTrades,
					score: gankTrades.score.slice(0, 4),
				},
			}),
		).toThrow();
		expect(() =>
			realProGanksSchema.parse({
				...file,
				gankTrades: {
					...gankTrades,
					score: gankTrades.score.map((row) => row.slice(0, 5)),
				},
			}),
		).toThrow();
		expect(() =>
			realProGanksSchema.parse({
				...file,
				gankTrades: { ...gankTrades, zones: [1, 2, 3, 4] },
			}),
		).toThrow();
	});
	it("keeps the roles of the other deaths in one row per gank lane: top, mid and bot (user, 14-12)", () => {
		for (const table of ["victims", "gankers"] as const) {
			expect(() =>
				realProGanksSchema.parse({
					...file,
					gankTrades: { ...gankTrades, [table]: gankTrades[table].slice(0, 2) },
				}),
			).toThrow();
			expect(() =>
				realProGanksSchema.parse({
					...file,
					gankTrades: { ...gankTrades, [table]: [12, 81, 20, 97, 110] },
				}),
			).toThrow();
		}
	});
});
