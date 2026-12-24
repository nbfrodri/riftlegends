import type { SeasonFinances } from "../finance/season-finances";
import type { BoardSeason } from "./objectives";

// A club's prestige is its place in its league by its fans (plan 30, fans and
// prestige). It never touches the seeds the competition plays with.

/**
 * The teams of `season` with the world rank of their prestige: inside each
 * league, its places share out the ranks its seeds have, so the level of the
 * league stays. `finances` knows the places of its own season and of the one
 * before it (P5); without them they are the seeds (P3).
 */
export function prestigeTeams(
	{ year, graph }: Pick<BoardSeason, "year" | "graph">,
	finances: SeasonFinances | null | undefined,
) {
	const seeds = [...graph.teams.values()];
	const ago = (finances?.season ?? year) - year;
	const placeOf = (team: string) => {
		const fans = finances?.clubs.get(team)?.budget.fans;
		if (ago === 0) return fans?.place;
		return ago === 1 ? fans?.previousPlace : undefined;
	};
	const ranks = new Map<string, number[]>();
	for (const { competition, rank } of [...seeds].sort(
		(a, b) => a.rank - b.rank,
	))
		ranks.set(competition, [...(ranks.get(competition) ?? []), rank]);
	return seeds.map((team) => {
		const place = placeOf(team.id);
		if (place === undefined) return team;
		const rank = ranks.get(team.competition)?.[place - 1];
		return { ...team, rank: rank ?? team.rank };
	});
}

/** What the boards, the players and the offers read of the clubs of `season`. */
export const prestigeContent = (
	season: Pick<BoardSeason, "year" | "graph" | "formats">,
	finances: SeasonFinances | null | undefined,
) => ({
	competitions: season.formats,
	teams: prestigeTeams(season, finances),
});

export interface RankedClub {
	readonly team: string;
	readonly fans: number;
	/** Its place among the seeds of its league, which breaks the ties (P2). */
	readonly seed: number;
}

/** How many places a club can gain or lose in a year (P1). */
const PLACES_A_YEAR = 2;

/**
 * The clubs of a league, by their places of the last year, in the ones of
 * the next. Each round only swaps neighbours, so nobody moves more than one
 * place in it.
 */
export function climb(clubs: readonly RankedClub[]): string[] {
	let order = [...clubs];
	for (let round = 0; round < PLACES_A_YEAR; round++) {
		const next: RankedClub[] = [];
		while (order.length) {
			const [above, below, ...rest] = order;
			if (!above) break;
			const passed =
				below && (below.fans - above.fans || above.seed - below.seed) > 0;
			next.push(...(passed ? [below, above] : [above]));
			order = passed ? rest : order.slice(1);
		}
		order = next;
	}
	return order.map(({ team }) => team);
}
