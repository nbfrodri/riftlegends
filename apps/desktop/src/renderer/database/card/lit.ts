import type { CardGroup, CardItem } from "./card-groups";

/** What is lit up in a card: one thing, or a whole group of them. */
export interface Lit {
	readonly key: string;
	readonly group?: true;
	/** From the lists, the lists stay; from the wheel, its detail takes over. */
	readonly by: "wheel" | "list";
}
export type OnLight = (lit: Lit | null) => void;

export interface Found {
	readonly group: CardGroup;
	/** Absent when the whole group is lit. */
	readonly item?: CardItem;
}

/** What `lit` is among `groups`; nothing once they have changed. */
export function findLit(
	groups: readonly CardGroup[],
	lit: Lit | null,
): Found | undefined {
	if (!lit) return undefined;
	for (const group of groups) {
		if (lit.group) {
			if (group.key === lit.key) return { group };
			continue;
		}
		const item = group.items.find(({ key }) => key === lit.key);
		if (item) return { group, item };
	}
	return undefined;
}
