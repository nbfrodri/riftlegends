import { describe, expect, it } from "vitest";
import { playOut } from "../../competition/quick-season.fixtures";
import type { Fact } from "../../server/dispatcher";
import { lazy } from "../../test/lazy";
import { careerCore } from "../career.fixtures";
import { careerOf, change } from "../prestige.fixtures";
import { fileOf, game, inPositions, newsOf } from "./news.fixtures";

// Plan 22 (#2234): two whole seasons of the real calendar, with made-up
// results and games, have no empty week in which anything was played.

/** Every series after its games, as a career saves them. */
const withGames = (facts: readonly { readonly type: string }[]) =>
	facts.flatMap((fact) => {
		if (fact.type !== "competition.seriesRecorded") return [fact];
		const { teams, score } = fact as unknown as {
			teams: [string, string];
			score: [number, number];
		};
		return [
			...Array.from({ length: score[0] + score[1] }, () => game(teams)),
			fact,
		];
	});

const twoSeasons = lazy(() => {
	const core = careerCore();
	const team = "Team Vitality";
	const facts: { type: string }[] = [
		...core.send("career.create", { team, seed: 2234 }),
	];
	const playSeason = () => {
		const { career, season } = careerOf(core);
		const played = playOut(season);
		facts.push(...withGames(played.facts));
		change(core, { season: { ...career.season, season: played.season } });
	};
	playSeason();
	facts.push(...core.send("career.nextSeason", {}));
	playSeason();
	const { career } = careerOf(core);
	const saved: Fact[] = inPositions(facts);
	const file = fileOf(saved);
	const weeks = (newsOf(career, file)?.weeks ?? []).map((at) => {
		const news = newsOf(career, file, at);
		if (!news) throw new Error("the week is not over");
		return news;
	});
	const played = new Set(
		file
			.newsWeeks()
			.flatMap((row, index, all) =>
				file.newsRows(row, all[index + 1]?.position, [
					"competition.seriesRecorded",
				]).facts.length
					? `${row.year} ${row.week}`
					: [],
			),
	);
	return weeks.map((week) => ({
		...week,
		isPlayed: played.has(`${week.year} ${week.week}`),
	}));
});

describe("two seasons of the real calendar", { timeout: 60_000 }, () => {
	it("have news every week in which anything is played", () => {
		const played = twoSeasons().filter(({ isPlayed }) => isPlayed);
		expect(played.length).toBeGreaterThan(60);
		const empty = played.filter(({ items }) => items.length === 0);
		expect(empty.map(({ year, week }) => [year, week])).toEqual([]);
	});

	it("say when play returns every other week, on a day of series", () => {
		const weeks = twoSeasons();
		expect(weeks.some(({ isPlayed }) => !isPlayed)).toBe(true);
		for (const { isPlayed, resumes, monday, year } of weeks) {
			expect(resumes === null).toBe(isPlayed);
			if (!resumes) continue;
			expect(resumes.day).toBeGreaterThanOrEqual(monday + 7);
			const back = weeks.find(
				(one) =>
					one.year === year &&
					one.monday <= resumes.day &&
					resumes.day < one.monday + 7,
			);
			expect(back?.isPlayed).toBe(true);
			// None is played between them.
			const between = weeks.filter(
				(one) =>
					one.year === year &&
					one.monday > monday &&
					one.monday + 7 <= resumes.day,
			);
			expect(between.every((one) => !one.isPlayed)).toBe(true);
		}
	});

	it("tell every split won, and those of one week together", () => {
		const titles = twoSeasons().flatMap(({ items }) =>
			items.filter((item) => item.class === "title"),
		);
		const splits = titles.filter(({ values }) => values.split !== undefined);
		expect(splits.length).toBeGreaterThan(10);
		expect(titles.length).toBeGreaterThan(splits.length);
	});
});
