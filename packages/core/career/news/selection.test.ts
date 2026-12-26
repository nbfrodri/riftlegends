import {
	NEWS_MAX,
	NEWS_TEMPLATES,
	type NewsClass,
	type NewsItem,
} from "@rift-legends/contracts";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { chosenOf } from "./index";

// Plan 22, N2 (#2043): the items a week keeps.

/** Few, so that a week often has too many of one. */
const classes: NewsClass[] = ["title", "transfer", "upset"];
const items = fc
	.array(
		fc.record({
			class: fc.constantFrom(...classes),
			importance: fc.integer({ min: 1, max: 3 }),
			closeness: fc.constantFrom("own", "league", "world"),
			day: fc.integer({ min: 0, max: 6 }),
		}),
		{ maxLength: 40 },
	)
	.map((all) =>
		all.map(
			(item, index): NewsItem => ({
				...item,
				id: `${item.class}:${index}`,
				template: NEWS_TEMPLATES[item.class][0],
				variant: 0,
				values: {},
				figure: null,
				people: [],
				clubs: [],
				link: { to: "ranking" },
			}),
		),
	)
	.map((all) => [...all].sort((a, b) => b.importance - a.importance));

const countBy = (all: readonly NewsItem[], of: NewsClass) =>
	all.filter((item) => item.class === of && item.closeness !== "own").length;

describe("the news a week keeps (N2)", () => {
	it("are eight at most, three of a class but for the user's own", () => {
		fc.assert(
			fc.property(items, (all) => {
				const chosen = chosenOf(all);
				expect(chosen.length).toBeLessThanOrEqual(NEWS_MAX);
				expect(new Set(chosen).size).toBe(chosen.length);
				for (const of of classes)
					expect(countBy(chosen, of)).toBeLessThanOrEqual(3);
			}),
		);
	});

	it("leave out one only when there is no room for it, the user's the last", () => {
		fc.assert(
			fc.property(items, (all) => {
				const chosen = chosenOf(all);
				for (const item of all.filter((one) => !chosen.includes(one))) {
					const full = chosen.length === NEWS_MAX;
					if (item.closeness === "own")
						expect(chosen.every(({ closeness }) => closeness === "own")).toBe(
							true,
						);
					expect(full || countBy(chosen, item.class) === 3).toBe(true);
				}
			}),
		);
	});

	it("go from the most to the least important", () => {
		fc.assert(
			fc.property(items, (all) => {
				const order = chosenOf(all).map(({ importance }) => importance);
				expect(order).toEqual([...order].sort((a, b) => b - a));
			}),
		);
	});
});
