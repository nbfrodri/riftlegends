import { describe, expect, it } from "vitest";
import { idiv } from "../math/int";
import type { Fact } from "../server/dispatcher";
import { careerCore } from "./career.fixtures";
import { dayReached } from "./day-reached";
import { projectFacts } from "./projections";

// Plan 51, P2 (#1733): the ranking week closes when the career's date passes
// its Sunday, as the season overview shows it, not when the next series is
// played.

type Game = ReturnType<typeof careerCore>;

const overviewOf = (game: Game) =>
	game.query("season.overview", {}) as { day: number | null; today?: number };
const overviewDay = (game: Game) => overviewOf(game).day;

/** The Monday that opens the week of `day` of `year`, as a season day. */
function mondayOf(year: number, day: number) {
	// Sakamoto's weekday of January 1, with Sunday as 0.
	const y = year - 1;
	const sunday = (y + idiv(y, 4) - idiv(y, 100) + idiv(y, 400) + 1) % 7;
	return day - ((sunday + day + 6) % 7);
}

/** One command, as the renderer sends them: AI days, then the user's series simulated. */
function step(game: Game) {
	const pending = game.season()?.season?.pending;
	if (pending) return game.send("season.simulateSeries", { series: pending });
	return game.send("season.playDay", { day: overviewDay(game), maxSeries: 2 });
}

describe("the day a career has reached (P2)", () => {
	it("is the day the season overview shows, none before the career", () => {
		const game = careerCore();
		expect(dayReached(game.session().state)).toBeUndefined();
		game.send("career.create", {
			team: "forge",
			content: "fictional",
			seed: 3,
		});
		for (let commands = 0; commands < 12; commands++) {
			const { today, day } = overviewOf(game);
			expect(dayReached(game.session().state)).toBe(today ?? day ?? undefined);
			step(game);
		}
	});

	it("closes the week of a career paused after its Sunday", () => {
		const game = careerCore();
		const facts = game.send("career.create", {
			team: "forge",
			content: "fictional",
			seed: 3,
		}) as Fact[];
		const year = Number(game.season()?.season?.year);
		let last: number | undefined;
		for (let commands = 0; commands < 400; commands++) {
			const played = step(game) as Fact[];
			facts.push(...played);
			for (const fact of played)
				if (fact.type === "competition.seriesRecorded") last = Number(fact.day);
			const reached = dayReached(game.session().state);
			if (
				last === undefined ||
				reached === undefined ||
				game.season()?.season?.pending ||
				mondayOf(year, reached) === mondayOf(year, last)
			)
				continue;
			// Without the date, the week waits for the next series.
			expect(projectFacts(null, facts).rows.rankingWeeks).toEqual([]);
			const { rankingWeeks } = projectFacts(null, facts, [], reached).rows;
			const teams = game.season()?.season?.graph.teams.size;
			expect(rankingWeeks).toHaveLength(Number(teams));
			expect(new Set(rankingWeeks.map(({ week }) => week)).size).toBe(1);
			return;
		}
		throw new Error("The career never paused after a week");
	});
});
