import type { ITEM_CATEGORIES } from "@rift-legends/contracts/real-item-builds";

type Category = (typeof ITEM_CATEGORIES)[number];

/**
 * Items whose CommunityDragon categories do not tell their generic item
 * (plan 46): the entry replaces what the rule gives. Each one cites the LoL
 * wiki page (CC BY-SA) that shows what the item is for.
 */
export const ITEM_MANUAL: Readonly<
	Record<number, { categories: readonly Category[]; source: string }>
> = {
	// Tier 3 boots of Berserker's Greaves, without the `Boots` category.
	3172: {
		categories: ["boots"],
		source: "https://wiki.leagueoflegends.com/en-us/Gunmetal_Greaves",
	},
	// Health only: a tank item that the rule needs armor or magic resist for.
	3083: {
		categories: ["tank"],
		source: "https://wiki.leagueoflegends.com/en-us/Warmog%27s_Armor",
	},
	3084: {
		categories: ["tank"],
		source: "https://wiki.leagueoflegends.com/en-us/Heartsteel",
	},
};
