import { quickDay } from "../../competition/quick-season.fixtures";
import type { Fact } from "../../server/dispatcher";
import { lazy } from "../../test/lazy";
import type { Career } from "../career";
import { careerCore } from "../career.fixtures";
import { dayReached } from "../day-reached";
import { careerOf } from "../prestige.fixtures";
import { mondayOf } from "../weeks";
import { fileOf, game, inPositions, newsOf } from "./news.fixtures";
import type { NewsFile } from "./read";

// A season of the real calendar with made-up results and games (plan 22;
// #2234), told as it goes and as the club of anyone.

export function careerSeason({ season }: Career) {
	if (!season.season) throw new Error("no season");
	return season.season;
}

/** Every series after its games, as a career saves them. */
export const withGames = (facts: readonly { readonly type: string }[]) =>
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

/** The year after its first day of each week, and once it is over. */
export const realYear = lazy(() => {
	const core = careerCore();
	const told: { type: string }[] = [
		...core.send("career.create", { team: "Team Vitality", seed: 2234 }),
	];
	const { career, season } = careerOf(core);
	const at = (now: typeof season) => ({
		career: { ...career, season: { ...career.season, season: now } },
		facts: told.length,
	});
	const steps = [];
	let week = 0;
	let now = season;
	const reachedIn = () => dayReached(at(now)) ?? 0;
	for (let next = quickDay(now); next; next = quickDay(now)) {
		now = next.season;
		told.push(...withGames(next.facts));
		const reached = reachedIn();
		if (reached < mondayOf(season.year, week + 1)) continue;
		while (reached >= mondayOf(season.year, week + 1)) week++;
		steps.push(at(now));
	}
	// Nothing is left to play: without its calendar, no week looks through it.
	const end = at({ ...now, calendar: [] });
	return { steps, end, facts: inPositions(told) as Fact[] };
});

/** `file` as if the user had managed `club` all along. */
export const managing = (file: NewsFile, club: string): NewsFile => {
	const rows = file.trajectoryRows();
	const trajectory = rows.trajectory.map((row) =>
		row.kind === "arrived" ? { ...row, team: club } : row,
	);
	return { ...file, trajectoryRows: () => ({ ...rows, trajectory }) };
};

/** Every week that is over, told. */
export const weeksTold = (career: Career, file: NewsFile) =>
	(newsOf(career, file)?.weeks ?? []).map((at) => {
		const news = newsOf(career, file, at);
		if (!news) throw new Error("the week is not over");
		return news;
	});

export const fileAt = (count: number) =>
	fileOf(realYear().facts.slice(0, count));
