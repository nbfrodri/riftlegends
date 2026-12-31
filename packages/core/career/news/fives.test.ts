import { type NewsItem, ROLES } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import {
	ended,
	game,
	moved,
	opening,
	series,
	week,
	withTitles,
} from "./news.fixtures";
import { weeksOf, yearAt } from "./small-year.fixtures";

// Plan 22 (#2255): who a cover draws of a club, and the series of a streak.

const RIVALS = ["breakwater", "sunspoke", "forge"];
type Teams = [string, string];

/** `count` series in a row of Shoal, each with its games. */
const run = (count: number, day: number, won = true) =>
	Array.from({ length: count }, (_, index) => {
		const rival = RIVALS[index % RIVALS.length] as string;
		const teams: Teams = won ? ["shoal", rival] : [rival, "shoal"];
		const lost = index % 2;
		return [
			...Array.from({ length: 2 + lost }, () => game(teams)),
			series(teams, [2, lost], day),
		];
	}).flat();

const streakOf = (items: readonly NewsItem[]) =>
	items.find((item) => item.class === "streak" && item.values.club === "shoal");
const five = (club: string) => ROLES.map((role) => `${club}-${role}`);

describe("the figure of a streak", () => {
	it("is its series, the first one first, as its club saw them", () => {
		const { items } = week(run(2, 11, false), { before: run(3, 4, false) });
		expect(streakOf(items)?.figure).toEqual({
			kind: "run",
			series: [
				{ rival: "breakwater", score: [0, 2] },
				{ rival: "sunspoke", score: [1, 2] },
				{ rival: "forge", score: [0, 2] },
				{ rival: "breakwater", score: [0, 2] },
				{ rival: "sunspoke", score: [1, 2] },
			],
		});
	});

	it("leaves out what was before the streak, and has the last eight", () => {
		const { items } = week(run(1, 11), {
			before: [...run(1, 3, false), ...run(10, 4)],
		});
		expect(streakOf(items)?.values.count).toBe(11);
		const { figure } = streakOf(items) ?? {};
		expect(figure).toMatchObject({ kind: "run" });
		const all = figure?.kind === "run" ? figure.series : [];
		expect(all).toHaveLength(8);
		expect(all.every(({ score: [own, other] }) => own > other)).toBe(true);
	});
});

describe("the five of a club", () => {
	it("are those of its last game until the week ends, in lineup order", () => {
		const teams: Teams = ["shoal", "forge"];
		const last = [
			game(teams),
			game(teams, {}, { "shoal-mid": "shoal-new" }),
			series(teams, [2, 0]),
			// Of other clubs, after it.
			game(["sunspoke", "breakwater"]),
			series(["sunspoke", "breakwater"], [1, 0]),
			// Of Shoal with others, once the week is over.
			game(teams, {}, { "shoal-top": "shoal-other" }),
			series(teams, [1, 0], 18),
		];
		const { items } = week(last, { before: run(4, 4) });
		expect(streakOf(items)?.fives).toEqual([
			{
				club: "shoal",
				players: five("shoal").map((id) =>
					id === "shoal-mid" ? "shoal-new" : id,
				),
			},
		]);
	});

	it("are the champions of a title", () => {
		const teams: Teams = ["shoal", "breakwater"];
		const facts = [
			...Array.from({ length: 3 }, () => game(teams)),
			series(teams, [3, 0]),
			ended,
		];
		const file = withTitles([[opening.length + 4, "shoal"]]);
		const { items } = week(facts, { file });
		expect(items.find((item) => item.class === "title")?.fives).toEqual([
			{ club: "shoal", players: five("shoal") },
		]);
	});

	it("are of both clubs of a final to play", () => {
		const final = weeksOf(yearAt())
			.flatMap(({ items }) => items)
			.find(({ template }) => template === "playoffsFinal");
		const { club = "", rival = "" } = final?.values ?? {};
		expect(final?.fives).toEqual([
			{ club, players: five(club) },
			{ club: rival, players: five(rival) },
		]);
	});

	it("are none without a game of the club, or in news of someone", () => {
		// A series whose games the career does not keep.
		const alone = run(5, 11).filter(({ type }) => type !== "match.ended");
		expect(streakOf(week(alone).items)?.fives).toEqual([]);
		const signs = [...run(1, 11), moved("shoal-top", {})];
		const { items } = week(signs);
		expect(items.find((item) => item.class === "transfer")?.fives).toEqual([]);
	});
});
