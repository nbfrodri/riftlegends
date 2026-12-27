import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import {
	bestChampion,
	type ChampionTeam,
	championsPhoto,
	yearsAround,
} from "./history-view";

describe("the years of the strip", () => {
	test.each([
		["the last ten", 2035, 2026, 2035],
		["the first ten", 2011, 2011, 2020],
		["around one of the middle", 2020, 2015, 2024],
	])("%s", (_, year, from, to) => {
		const years = yearsAround({ first: 2011, last: 2035, year });
		expect([years[0], years.at(-1)]).toEqual([from, to]);
		expect(years).toHaveLength(10);
	});

	test("all of them when there are fewer", () => {
		expect(yearsAround({ first: 2026, last: 2028, year: 2027 })).toEqual([
			2026, 2027, 2028,
		]);
	});

	test("the chosen one is always there, and nothing out of range", async () => {
		const range = fc
			.tuple(fc.integer({ min: 2011, max: 2030 }), fc.nat(60), fc.nat(60))
			.map(([first, more, at]) => ({
				first,
				last: first + more,
				year: first + Math.min(at, more),
			}));
		await fc.assert(
			fc.property(range, ({ first, last, year }) => {
				const years = yearsAround({ first, last, year });
				expect(years).toContain(year);
				expect(years[0]).toBeGreaterThanOrEqual(first);
				expect(years.at(-1)).toBeLessThanOrEqual(last);
				expect(years).toHaveLength(Math.min(10, last - first + 1));
			}),
		);
	});
});

describe("the champions in their photo", () => {
	const ROLES = ["top", "jungle", "mid", "bot", "support"] as const;
	const team = (mvp: string | null, five = 5): ChampionTeam => ({
		players: ROLES.slice(0, five).map((role) => ({
			id: role,
			name: role,
			role,
		})),
		others: [],
		substitutes: [],
		coach: null,
		mvp,
		finalMvp: null,
	});
	const ids = (champions: ChampionTeam) =>
		championsPhoto(champions).map(({ player }) => player.id);

	test("the best one stands in the middle and in front", () => {
		const photo = championsPhoto(team("bot"));
		expect(photo.map(({ player }) => player.id)).toEqual([
			"top",
			"jungle",
			"bot",
			"mid",
			"support",
		]);
		const near = photo.map(({ near }) => near);
		expect(Math.max(...near)).toBe(near[2]);
	});

	test("the best of the final, when the best of it all was a rival", () => {
		const champions = { ...team("a-rival"), finalMvp: "support" };
		expect(ids(champions)[2]).toBe("support");
		expect(bestChampion(champions)?.id).toBe("support");
		expect(bestChampion({ ...champions, mvp: "top" })?.id).toBe("top");
	});

	test("without one they stand in the order of their roles, all alike", () => {
		expect(ids(team(null))).toEqual([...ROLES]);
		expect(new Set(championsPhoto(team(null)).map(({ near }) => near))).toEqual(
			new Set([1]),
		);
	});

	test("the few known of a real year keep their order and size", () => {
		expect(ids(team("jungle", 3))).toEqual(["top", "jungle", "mid"]);
		expect(
			championsPhoto(team("jungle", 3)).every(({ near }) => near === 1),
		).toBe(true);
	});
});
