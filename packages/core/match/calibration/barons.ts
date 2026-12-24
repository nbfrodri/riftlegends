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
