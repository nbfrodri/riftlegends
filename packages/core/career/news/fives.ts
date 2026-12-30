import type { NewsFigure, NewsItem } from "@rift-legends/contracts";
import { NEWS_RUN } from "@rift-legends/contracts";
import { lastFive } from "./games";
import type { NewsWeek, YearSeries } from "./read";

// What only the covers draw (plan 22; #2255): the five of a club, and the
// series of a streak. Both are read once the stories of the week are chosen.

/** The clubs whose five an item is drawn with. */
function drawnWhole({ class: kind, template, values, people }: NewsItem) {
	const { club, rival } = values;
	switch (kind) {
		case "title":
		case "regular":
		case "ranking":
		case "streak":
			return [club];
		case "playoffs":
			return template === "playoffsFinal" ? [club, rival] : [];
		case "decision":
			return people.length ? [] : [club];
		default:
			return [];
	}
}

export const fivesOf = (week: NewsWeek, item: NewsItem): NewsItem["fives"] =>
	drawnWhole(item).flatMap((club) => {
		const players = club === undefined ? [] : lastFive(week, club);
		return club !== undefined && players.length ? [{ club, players }] : [];
	});

/** The last of the `count` series in a row of `club`, the latest at `last`. */
export function runFigure(
	week: NewsWeek,
	{ club, count, last }: { club: string; count: number; last: number },
) {
	const isIn = ({ position, team, opponent }: YearSeries) =>
		position <= last && (team === club || opponent === club);
	return (): NewsFigure => ({
		kind: "run",
		series: week
			.yearSeries()
			.filter(isIn)
			.slice(-count)
			.slice(-NEWS_RUN)
			.map(({ team, opponent, score: [won, lost] }) =>
				team === club
					? { rival: opponent, score: [won, lost] }
					: { rival: team, score: [lost, won] },
			),
	});
}
