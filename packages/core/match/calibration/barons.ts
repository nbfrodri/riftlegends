import takes from "../../content/real/pro-barons.json";
import timelines from "../../content/real/timelines.json";
import type { Game } from "./bands";

/** Barons per game and share of games with two or more (K35, #1254). */
const shape = (barons: readonly number[]) => ({
	mean: barons.reduce((all, n) => all + n, 0) / barons.length,
	many: barons.filter((n) => n >= 2).length / barons.length,
});

export const baronsPerGame = (
	games: readonly { readonly objectives: Pick<Game["objectives"], "barons"> }[],
) => shape(games.map((g) => g.objectives.barons));

/** The pros' own; a game with more than five counts as five. */
export const proBarons = shape(
	timelines.bands.k35.baron.perGame.flatMap((games, barons) =>
		Array.from({ length: games }, () => barons),
	),
);

const [same = 0, seconds = 1] = takes.sameTeam;
const share = same / seconds;
/** How often the pros' second baron goes to the team of the first, 73.1 ± 1.8 %, with a margin of four standard errors, set before measuring the change (#2069). */
export const proSameTeam = { share, margin: 0.071 };

/** The same of `games`, of the ones with a second baron. */
export function sameTeamShare(
	games: readonly {
		readonly objectives: Pick<Game["objectives"], "sameTeamBaron">;
	}[],
) {
	const seconds = games.flatMap((g) => g.objectives.sameTeamBaron ?? []);
	return seconds.filter(Boolean).length / seconds.length;
}
