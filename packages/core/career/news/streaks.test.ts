import { describe, expect, it } from "vitest";
import type { Career } from "../career";
import {
	closing,
	ended,
	fileOf,
	inPositions,
	newsOf,
	opened,
	opening,
	series,
	withTitles,
	YEAR,
} from "./news.fixtures";
import type { NewsFile } from "./read";

// Plan 22 (#2234): the runs of wins and losses, as they are on Sunday.

const MONDAY = 11;
/** The streaks told of the week of day 11, after `before` series of earlier. */
function streaks(
	before: readonly object[],
	week: readonly object[],
	career = opened,
	file = (facts: NewsFile) => facts,
) {
	const facts = inPositions([...opening, ...before, ...week, closing] as never);
	const news = newsOf(career, file(fileOf(facts)), { year: YEAR, week: 2 });
	return (news?.items ?? [])
		.filter((item) => item.class === "streak")
		.map(({ template, values }) => [template, values.club, values.count]);
}
const CLUBS = ["shoal", "breakwater", "sunspoke", "forge"];
/** `club` wins or loses `count` series, each against the next of the others. */
function run(club: string, count: number, day: number, won = true) {
	const rivals = CLUBS.filter((id) => id !== club);
	return Array.from({ length: count }, (_, index) => {
		const rival = rivals[index % rivals.length] as string;
		return won
			? series([club, rival], [1, 0], day)
			: series([rival, club], [1, 0], day);
	});
}
/** The career with Shoal's club in another league than Forge. */
function withShoalAbroad(): Career {
	const { season } = opened.season;
	const shoal = season?.graph.teams.get("shoal");
	if (!season || !shoal) throw new Error("no season");
	const teams = new Map(season.graph.teams);
	teams.set("shoal", { ...shoal, competition: "abroad" });
	const graph = { ...season.graph, teams };
	return {
		...opened,
		season: { ...opened.season, season: { ...season, graph } },
	};
}

describe("a streak", () => {
	it.each([
		[4, 0, []],
		[4, 1, [["streakWins", "shoal", 5]]],
		// Told already, until three more.
		[5, 1, []],
		[6, 2, [["streakWins", "shoal", 8]]],
		[0, 5, [["streakWins", "shoal", 5]]],
	])("of %i and %i more is told in the user's league", (past, now, told) => {
		expect(streaks(run("shoal", past, 4), run("shoal", now, MONDAY))).toEqual(
			told,
		);
	});

	it("of losses is told too, with its score from the club that lost", () => {
		expect(
			streaks(run("shoal", 4, 4, false), run("shoal", 1, MONDAY, false)),
		).toEqual([["streakLosses", "shoal", 5]]);
	});

	it("that ends before Sunday is not told", () => {
		expect(
			streaks(run("shoal", 4, 4), [
				...run("shoal", 1, MONDAY),
				...run("shoal", 1, MONDAY + 1, false),
			]),
		).toEqual([]);
	});

	it("is not told of the final that its title already tells", () => {
		const won = [...run("shoal", 1, MONDAY), ended];
		const end = opening.length + 4 + won.length - 1;
		const told = (file: Parameters<ReturnType<typeof withTitles>>[0]) =>
			withTitles([[end, "shoal"]])(file);
		expect(streaks(run("shoal", 4, 4), won)).toHaveLength(1);
		expect(streaks(run("shoal", 4, 4), won, opened, told)).toEqual([]);
		// Nor the run of losses of who lost it.
		const lost = [...run("shoal", 1, MONDAY, false), ended];
		const rival = CLUBS.filter((id) => id !== "shoal")[0] as string;
		const other = (file: Parameters<ReturnType<typeof withTitles>>[0]) =>
			withTitles([[end, rival]])(file);
		expect(streaks(run("shoal", 4, 4, false), lost, opened, other)).toEqual([]);
	});

	it("of another league is told only of wins and from the seventh", () => {
		const career = withShoalAbroad();
		const told = (past: number, won = true) =>
			streaks(run("shoal", past, 4, won), run("shoal", 1, MONDAY, won), career);
		expect(told(5)).toEqual([]);
		expect(told(6)).toEqual([["streakWins", "shoal", 7]]);
		expect(told(6, false)).toEqual([]);
	});
});
