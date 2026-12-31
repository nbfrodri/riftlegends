import { ROLES, type Role } from "@rift-legends/contracts";
import { max, roundHalfEven } from "../../math/int";
import { byId, groupBy } from "../awards";
import {
	type Appearance,
	appearancesIn,
	type Recorded,
	recorded,
} from "./games";
import type { NewsWeek } from "./read";
import { type NewsSource, toCompetition } from "./story";

// The team of the week (plan 22; #2081): of the user's league or, while it
// rests, of whatever else was played, so no week with games is without news
// (#2234).

/** The games that are enough for it, however many others play. */
const ENOUGH = 2;

/** Everyone who played `role`, the best first, each with his mean in it. */
function rankedIn(lines: readonly Appearance[], role: Role) {
	const own = lines.filter((line) => line.role === role);
	const all = [...groupBy(own, ({ player }) => player).values()];
	const most = all.map((games) => games.length).reduce(max, 0);
	const isRegular = ({ length }: readonly Appearance[]) =>
		length >= ENOUGH || length * 2 >= most;
	return all
		.map((games) => ({
			games,
			sum: games.reduce((sum, { rating }) => sum + rating, 0),
		}))
		.sort(
			(a, b) =>
				Number(isRegular(b.games)) - Number(isRegular(a.games)) ||
				b.sum * a.games.length - a.sum * b.games.length ||
				b.games.length - a.games.length ||
				byId(a.games[0]?.player ?? "", b.games[0]?.player ?? ""),
		)
		.flatMap(({ games, sum }) => {
			const last = games.at(-1);
			return last
				? [{ ...last, rating: roundHalfEven(sum, games.length) }]
				: [];
		});
}

/**
 * The best mean of each position, among those who played enough games or half as
 * many as who played most in it; of a tie, who played more. Who was the best in
 * two leaves the second to the next one, who may have played less if there is
 * nobody else: any game has ten players, so there are always five.
 */
function bestFive(
	lines: readonly Appearance[],
	[role, ...rest]: readonly Role[] = ROLES,
	taken: ReadonlySet<string> = new Set(),
): readonly Appearance[] | undefined {
	if (!role) return [];
	for (const best of rankedIn(lines, role)) {
		if (taken.has(best.player)) continue;
		const others = bestFive(lines, rest, new Set([...taken, best.player]));
		if (others) return [best, ...others];
	}
	return undefined;
}

/**
 * The series of the week to choose from: those of the user's league, with the
 * club they had each day, or else of an international or of the league with the
 * most series.
 */
function chosenSeries(week: NewsWeek): readonly Recorded[] {
	const all = recorded(week);
	const last = all
		.filter(({ position, competition }) => {
			const club = week.clubAt(position);
			return (
				club !== null && week.graph.teams.get(club)?.competition === competition
			);
		})
		.at(-1);
	const groups = groupBy(all, ({ competition }) => competition);
	const own = last && groups.get(last.competition);
	if (own) return own;
	const isLeague = (competition: string) =>
		Number(week.graph.leagues.has(competition));
	const [first] = [...groups].sort(
		([a, one], [b, other]) =>
			isLeague(a) - isLeague(b) || other.length - one.length || byId(a, b),
	);
	return first?.[1] ?? [];
}

export const teamOfTheWeek: NewsSource = {
	facts: ["competition.seriesRecorded"],
	tell: (week) => {
		const all = chosenSeries(week);
		const last = all.at(-1);
		const five = bestFive(all.flatMap((series) => appearancesIn(week, series)));
		const [best] = [...(five ?? [])].sort((a, b) => b.rating - a.rating);
		if (!last || !five || !best) return [];
		const { competition, position, day } = last;
		const { player, rating } = best;
		return [
			{
				class: "weekly",
				template: "weekly",
				position,
				day,
				event: "weekly",
				values: {
					...{ competition, player, rating },
					players: five.map((line) => line.player),
				},
				importance: 1,
				link: toCompetition(competition),
				figure: () => ({ kind: "lineup", players: [...five] }),
			},
		];
	},
};
