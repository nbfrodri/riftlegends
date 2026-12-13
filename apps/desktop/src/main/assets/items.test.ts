import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { png } from "./cache-test-kit";
import itemBuilds from "./item-builds.fixture.json";
import { itemIconFile, wantedItemIds } from "./items";

const icons = "/lol-game-data/assets/ASSETS/Items/Icons2D";
const served =
	"/16.23/plugins/rcp-be-lol-game-data/global/default/assets/items/icons2d/";

describe("item icon paths (plan 46, #1527)", () => {
	it.each([
		[
			`${icons}/3031_Marksman_T3_InfinityEdge.png`,
			"3031_marksman_t3_infinityedge.png",
		],
		// Real shapes: a dotted name and a subfolder.
		[
			`${icons}/3032_Innervating_Locket.Project_Jade.png`,
			"3032_innervating_locket.project_jade.png",
		],
		[
			`${icons}/Strawberry/9168_WeaponLock.png`,
			"strawberry/9168_weaponlock.png",
		],
	])(
		"serves %s lower-cased under the patch's icon folder",
		(iconPath, file) => {
			const asset = itemIconFile("16.23", 3031, iconPath);
			expect(asset?.path).toBe("items/3031.png");
			expect(asset?.url.href).toBe(
				`https://raw.communitydragon.org${served}${file}`,
			);
			expect(asset?.limit).toBe(1024 * 1024);
			expect(asset?.check?.(png)).toBe(true);
			expect(asset?.check?.(Buffer.from("<html>"))).toBe(false);
		},
	);

	it.each([
		`${icons}/../x.png`,
		`${icons}/a/../x.png`,
		`${icons}/./x.png`,
		`${icons}/.x.png`,
		`${icons}/x..png`,
		`${icons}/%2e%2e/x.png`,
		`${icons}\\..\\x.png`,
		`${icons}/x.png?y`,
		`${icons}/x.png#y`,
		`${icons}/a/b/c/x.png`,
		`${icons}/x.jpg`,
		`${icons}/`,
		`https://example.com${icons}/x.png`,
		`//example.com${icons}/x.png`,
		"/lol-game-data/assets/ASSETS/Characters/Ahri/x.png",
		`${icons}/${"a".repeat(300)}.png`,
		undefined,
		7,
	])("rejects %s", (iconPath) => {
		expect(itemIconFile("16.23", 3031, iconPath)).toBeUndefined();
	});

	it("any accepted path stays an https file under the icon folder of CommunityDragon", () => {
		const segment = fc.stringMatching(/^[A-Za-z0-9_.%/\\?#:-]{0,40}$/);
		fc.assert(
			fc.property(segment, fc.boolean(), (tail, prefixed) => {
				const iconPath = prefixed ? `${icons}/${tail}` : tail;
				const asset = itemIconFile("16.23", 3031, iconPath);
				if (!asset) return;
				expect(asset.url.origin).toBe("https://raw.communitydragon.org");
				expect(asset.url.pathname.startsWith(served)).toBe(true);
				expect(asset.url.pathname).toBe(asset.url.pathname.toLowerCase());
				expect(asset.url.search + asset.url.hash).toBe("");
				const rest = asset.url.pathname.slice(served.length).split("/");
				expect(
					rest.every((part) => /^[a-z0-9_]+(\.[a-z0-9_]+)*$/.test(part)),
				).toBe(true);
				expect(asset.path).toBe("items/3031.png");
			}),
			{ numRuns: 2000 },
		);
	});
});

describe("the item ids main asks for", () => {
	it("are the builds' item list, sorted and without repeats", () => {
		expect(wantedItemIds(itemBuilds)).toEqual([3031, 3075, 3157]);
		expect(
			wantedItemIds({ items: [{ id: 3075 }, { id: 3031 }, { id: 3075 }] }),
		).toEqual([3031, 3075]);
	});

	it.each([
		["nothing", undefined],
		["no list", {}],
		["an id that is not a whole number", { items: [{ id: 30.5 }] }],
		["an id of another mode", { items: [{ id: 223031 }] }],
		["a negative id", { items: [{ id: -1 }] }],
		[
			"too many items",
			{ items: Array.from({ length: 513 }, (_, i) => ({ id: i + 1 })) },
		],
	])("are none for %s", (_case, builds) => {
		expect(wantedItemIds(builds)).toEqual([]);
	});
});
