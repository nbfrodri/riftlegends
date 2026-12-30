import { describe, expect, it } from "vitest";
import { playOut } from "../../competition/quick-season.fixtures";
import { stageKey } from "../../competition/stage-model";
import type { Fact } from "../../server/dispatcher";
import { lazy } from "../../test/lazy";
import type { Career } from "../career";
import { careerCore } from "../career.fixtures";
import { careerOf, change } from "../prestige.fixtures";
import { fileOf, game, inPositions, newsOf } from "./news.fixtures";

// Plan 22 (#2234): two whole seasons of the real calendar, with made-up
// results and games, have no empty week in which anything was played.

function careerSeason({ season }: Career) {
	if (!season.season) throw new Error("no season");
	return season.season;
}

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
	return {
		career,
		saved,
		weeks: weeks.map((week) => ({
			...week,
			isPlayed: played.has(`${week.year} ${week.week}`),
		})),
	};
});

describe("two seasons of the real calendar", { timeout: 60_000 }, () => {
	it("have news every week in which anything is played", () => {
		const played = twoSeasons().weeks.filter(({ isPlayed }) => isPlayed);
		expect(played.length).toBeGreaterThan(60);
		const empty = played.filter(({ items }) => items.length === 0);
		expect(empty.map(({ year, week }) => [year, week])).toEqual([]);
	});

	it("say when play returns every other week, on a day of series", () => {
		const { weeks } = twoSeasons();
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
		const titles = twoSeasons().weeks.flatMap(({ items }) =>
			items.filter((item) => item.class === "title"),
		);
		const splits = titles.filter(({ values }) => values.split !== undefined);
		expect(splits.length).toBeGreaterThan(10);
		expect(titles.length).toBeGreaterThan(splits.length);
	});

	it("say who is out only of clubs that play no more there", () => {
		const { career, saved, weeks } = twoSeasons();
		const { graph } = careerSeason(career);
		const splitOf = (competition: string, stage: string) =>
			graph.nodes.get(stageKey({ competition, stage }))?.stage.name?.split;
		const seasons = saved.filter(({ type }) => type === "season.created");
		const told = weeks.flatMap(({ items }) =>
			items.filter(({ template }) =>
				["playoffsOut", "playoffsFinal", "eventOut", "regular"].includes(
					template,
				),
			),
		);
		expect(new Set(told.map(({ template }) => template)).size).toBe(4);
		for (const { id, values } of told) {
			const from = Number(id.split(":")[1]);
			const fact = saved[from];
			const until =
				seasons.find(({ position }) => position > from)?.position ??
				saved.length;
			const split = splitOf(String(fact?.competition), String(fact?.stage));
			const later = saved
				.slice(from + 1, until)
				.filter(
					(one) =>
						one.type === "competition.seriesRecorded" &&
						one.competition === fact?.competition &&
						splitOf(String(one.competition), String(one.stage)) === split,
				)
				.flatMap(({ teams }) => teams as string[]);
			expect(later.filter((club) => values.clubs?.includes(club))).toEqual([]);
		}
	});

	it("have no two items with the same id in a week", () => {
		for (const { items } of twoSeasons().weeks)
			expect(new Set(items.map(({ id }) => id)).size).toBe(items.length);
	});

	it("follow every league and international", () => {
		const { career, weeks } = twoSeasons();
		const about = new Map<string, Set<string>>();
		for (const { class: kind, values } of weeks.flatMap(({ items }) => items))
			for (const id of [values.competition, ...(values.leagues ?? [])])
				if (id) about.set(id, (about.get(id) ?? new Set()).add(kind));
		const { graph } = careerSeason(career);
		for (const { ref } of graph.nodes.values()) {
			const { competition } = ref;
			const wanted = graph.leagues.has(competition)
				? ["title", "regular", "playoffs"]
				: ["title", "event", "qualified"];
			expect([...(about.get(competition) ?? [])], competition).toEqual(
				expect.arrayContaining(wanted),
			);
		}
	});
});
