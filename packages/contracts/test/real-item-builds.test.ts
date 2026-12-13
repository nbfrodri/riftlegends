import { describe, expect, expectTypeOf, it } from "vitest";
import type { Item } from "../draft/match";
import {
	ITEM_CATEGORIES,
	MIN_BUILD_GAMES,
	realItemBuildsSchema,
} from "../draft/real-item-builds";

const file = {
	provenance: {
		builds: {
			source: "Leaguepedia",
			domain: "lol.fandom.com",
			licence: "CC BY-SA 3.0",
			attribution: "x",
			season: 2026,
			rows: 100,
			unmatched: 2,
			minGames: 10,
			maxItems: 12,
		},
		items: {
			source: "CommunityDragon",
			patch: "16.23",
			url: "https://raw.communitydragon.org/16.23/x.json",
			retrievedAt: "2026-12-13T10:00:00.000Z",
		},
	},
	items: [
		{ id: 3031, categories: ["crit"] },
		{ id: 3075, categories: ["tank", "armor", "antiHeal"] },
		{ id: 3111, categories: ["boots"] },
	],
	champions: [
		{ champion: "Aatrox", kind: "assassin" },
		{ champion: "Jinx", kind: "carry" },
	],
	builds: [
		{ champion: "Jinx", role: "bot", games: 12, items: [3031, 3111] },
	],
	kinds: [{ kind: "carry", role: "bot", items: [3031, 3111] }],
	roles: [{ role: "top", items: [3075, 3111] }],
};

const withBuild = (build: Record<string, unknown>) => ({
	...file,
	builds: [{ ...file.builds[0], ...build }],
});

describe("realItemBuildsSchema", () => {
	it("accepts a valid file", () => {
		expect(realItemBuildsSchema.parse(file)).toEqual(file);
	});
	it("uses the simulation's nine items as categories", () => {
		expectTypeOf<(typeof ITEM_CATEGORIES)[number]>().toEqualTypeOf<Item>();
		expect(ITEM_CATEGORIES).toHaveLength(9);
	});
	it("rejects an item id that is not an integer and an unknown category", () => {
		const items = (item: Record<string, unknown>) => ({
			...file,
			items: [...file.items, item],
		});
		expect(() =>
			realItemBuildsSchema.parse(items({ id: 1.5, categories: ["crit"] })),
		).toThrow();
		expect(() =>
			realItemBuildsSchema.parse(items({ id: 1, categories: ["shop"] })),
		).toThrow();
		expect(() =>
			realItemBuildsSchema.parse(items({ id: 1, categories: [] })),
		).toThrow();
	});
	it("rejects a list with a repeated item or an item without categories", () => {
		expect(() =>
			realItemBuildsSchema.parse(withBuild({ items: [3031, 3031] })),
		).toThrow();
		expect(() =>
			realItemBuildsSchema.parse(withBuild({ items: [3031, 9999] })),
		).toThrow();
		expect(() =>
			realItemBuildsSchema.parse({
				...file,
				roles: [{ role: "top", items: [9999] }],
			}),
		).toThrow();
	});
	it("rejects a champion list below the minimum games or over 12 items", () => {
		expect(() =>
			realItemBuildsSchema.parse(withBuild({ games: MIN_BUILD_GAMES - 1 })),
		).toThrow();
		const items = Array.from({ length: 13 }, (_, index) => index + 1);
		expect(() =>
			realItemBuildsSchema.parse({
				...withBuild({ items }),
				items: items.map((id) => ({ id, categories: ["crit"] })),
			}),
		).toThrow();
	});
	it("rejects duplicated lists, unknown champions and extra keys", () => {
		expect(() =>
			realItemBuildsSchema.parse({
				...file,
				builds: [file.builds[0], file.builds[0]],
			}),
		).toThrow();
		expect(() =>
			realItemBuildsSchema.parse(withBuild({ champion: "Nobody" })),
		).toThrow();
		expect(() =>
			realItemBuildsSchema.parse(withBuild({ player: "x" })),
		).toThrow();
		expect(() => realItemBuildsSchema.parse({ ...file, games: [] })).toThrow();
	});
});
