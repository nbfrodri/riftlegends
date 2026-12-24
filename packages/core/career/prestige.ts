import type { SeasonFinances } from "../finance/season-finances";
import type { BoardSeason } from "./objectives";

// A club's prestige is its place in its league by its fans (plan 30, fans and
// prestige). It never touches the seeds the competition plays with.

/** The clubs of `season` by their prestige. */
export const prestigeTeams = (
	{ graph }: Pick<BoardSeason, "year" | "graph">,
	_finances: SeasonFinances | null | undefined,
) => [...graph.teams.values()];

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
