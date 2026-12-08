import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
	maxOfferLevel,
	REPUTATION_MAX,
	reputation,
	reputationOfFacts,
	type SeasonRecord,
	seasonRecords,
} from "./reputation";

// Plan 14 §6.2, R1 to R5: the manager's reputation is derived from the facts,
// never saved: 40 % finishing places, 30 % titles and 30 % league level.

const strong = 9000;
const weak = 2000;
const club = { level: strong, placement: 1, teams: 10 };

const record = (over: Partial<SeasonRecord> = {}): SeasonRecord => ({
	season: 2026,
	level: strong,
	placement: 1,
	teams: 10,
	titles: [],
	...over,
});

describe("reputation from the facts (R1)", () => {
	it("goes from 0 to 10,000 and gives its breakdown", () => {
		const best = reputation({
			start: club,
			seasons: [record({ titles: [REPUTATION_MAX, REPUTATION_MAX] })],
		});
		const worst = reputation({
			start: club,
			seasons: [record({ level: 0, placement: 10, titles: [] })],
		});
		expect(best.value).toBe(REPUTATION_MAX);
		expect(worst.value).toBe(0);
		expect(best.parts.placements.weight).toBe(40);
		expect(best.parts.titles.weight).toBe(30);
		expect(best.parts.level.weight).toBe(30);
		expect(
			best.parts.placements.points +
				best.parts.titles.points +
				best.parts.level.points,
		).toBe(best.value);
	});

	it("counts only the last 3 seasons", () => {
		const old = record({ season: 2023, placement: 10, level: 0 });
		const recent = [2024, 2025, 2026].map((season) => record({ season }));
		const withOld = reputation({ start: club, seasons: [old, ...recent] });
		const without = reputation({ start: club, seasons: recent });
		expect(withOld).toEqual(without);
		expect(withOld.seasons).toBe(3);
	});

	it("weighs what there is with fewer than 3 seasons", () => {
		const one = reputation({ start: club, seasons: [record()] });
		const three = reputation({
			start: club,
			seasons: [2024, 2025, 2026].map((season) => record({ season })),
		});
		expect(one.seasons).toBe(1);
		expect(one.value).toBe(three.value);
	});
});

describe("starting reputation (R2)", () => {
	it("comes from the club's place and its league level before any season", () => {
		const top = reputation({ start: club, seasons: [] });
		const middle = reputation({
			start: { level: strong, placement: 5, teams: 10 },
			seasons: [],
		});
		expect(top.seasons).toBe(0);
		expect(top.value).toBeGreaterThan(middle.value);
		expect(middle.value).toBeGreaterThan(0);
	});

	it("is low and never negative for the last team of a minor league", () => {
		const last = reputation({
			start: { level: 0, placement: 10, teams: 10 },
			seasons: [],
		});
		expect(last.value).toBe(0);
		const nearly = reputation({
			start: { level: 500, placement: 10, teams: 10 },
			seasons: [],
		});
		expect(nearly.value).toBeGreaterThanOrEqual(0);
		expect(nearly.value).toBeLessThan(1000);
	});
});

