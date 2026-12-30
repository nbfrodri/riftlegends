import {
	NEWS_MAX,
	NEWS_TEMPLATES,
	type NewsClass,
	type NewsItem,
	type NewsTemplate,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { chosenOf } from "./index";

// Plan 22, N2 (#2043): the items a week keeps.

/** Few, so that a week often has too many of one. */
const classes: NewsClass[] = ["title", "transfer", "popularity"];
/** Those with a most in a week: every title is told (#2234). */
const CAPPED = classes.filter((one) => one !== "title");
const items = fc
	.array(
		fc.record({
			class: fc.constantFrom(...classes),
			importance: fc.integer({ min: 1, max: 3 }),
			closeness: fc.constantFrom("own", "league", "world"),
			day: fc.integer({ min: 0, max: 6 }),
			last: fc.boolean(),
		}),
		{ maxLength: 40 },
	)
	.map((all) =>
		all.map(
			({ last, ...item }, index): NewsItem => ({
				...item,
				id: `${item.class}:${index}`,
				// A star or a legend, of the popularity.
				template: NEWS_TEMPLATES[item.class].at(last ? 1 : 0) as NewsTemplate,
				variant: 0,
				values: {},
				figure: null,
				fives: [],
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
	it("are eight at most, three of a class but for titles and the user's own", async () => {
		await fc.assert(
			fc.property(items, (all) => {
				const chosen = chosenOf(all);
				expect(chosen.length).toBeLessThanOrEqual(NEWS_MAX);
				expect(new Set(chosen).size).toBe(chosen.length);
				for (const of of CAPPED)
					expect(countBy(chosen, of)).toBeLessThanOrEqual(3);
			}),
		);
	});

	it("leave out one only when there is no room for it, the user's the last", async () => {
		await fc.assert(
			fc.property(items, (all) => {
				const chosen = chosenOf(all);
				for (const item of all.filter((one) => !chosen.includes(one))) {
					const full = chosen.length === NEWS_MAX;
					if (item.closeness === "own")
						expect(chosen.every(({ closeness }) => closeness === "own")).toBe(
							true,
						);
					const capped =
						item.class !== "title" && countBy(chosen, item.class) === 3;
					expect(full || capped).toBe(true);
				}
			}),
		);
	});

	it("go from the most to the least important", async () => {
		await fc.assert(
			fc.property(items, (all) => {
				const order = chosenOf(all).map(({ importance }) => importance);
				expect(order).toEqual([...order].sort((a, b) => b - a));
			}),
		);
	});

	it("take the user's league before the world when as important (#2234)", async () => {
		await fc.assert(
			fc.property(items, (all) => {
				const chosen = chosenOf(all);
				const isOut = (item: NewsItem) => !chosen.includes(item);
				for (const mine of all.filter(
					(item) => item.closeness === "league" && isOut(item),
				)) {
					// Its class is full of others of the league, or it is less important.
					const instead = chosen.filter(
						({ closeness, importance, template, class: of }) =>
							closeness === "world" &&
							importance === mine.importance &&
							template !== "star" &&
							(chosen.length === NEWS_MAX || of === mine.class),
					);
					const capped = countBy(chosen, mine.class) === 3;
					expect(
						capped
							? instead.filter((item) => item.class === mine.class)
							: instead,
					).toEqual([]);
				}
			}),
		);
	});

	it("keep a place for the best new star, whatever the legends", async () => {
		await fc.assert(
			fc.property(items, (all) => {
				const chosen = chosenOf(all);
				const star = all.find(
					({ template, closeness }) =>
						template === "star" && closeness !== "own",
				);
				const own = all.filter(({ closeness }) => closeness === "own");
				if (star && own.length < NEWS_MAX) expect(chosen).toContain(star);
			}),
		);
	});
});
