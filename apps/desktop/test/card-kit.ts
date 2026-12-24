import type {
	CardGroup,
	CardItem,
} from "../src/renderer/database/card/card-groups";

/** One thing of a card, with a plain text for each of its parts. */
export const cardItem = (
	key: string,
	value: number | null,
	rest: Partial<CardItem> = {},
): CardItem => ({
	key,
	name: key,
	full: `Full ${key}`,
	what: `What ${key} does.`,
	value,
	figure: value === null ? "—" : String(value),
	notes: [],
	...rest,
});

export const cardGroup = (
	key: string,
	items: readonly CardItem[],
	rest: Partial<CardGroup> = {},
): CardGroup => ({ key, name: key, average: 70, items, ...rest });
