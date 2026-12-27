import { between } from "./band-math";
import type { BandRow, Game } from "./bands";
import { FAVOURITE } from "./pro-bands";

/** K1 on games of a favourite: blue, with 10 more points in every attribute. */
export function favouriteRow(
	pool: string,
	games: readonly Pick<Game, "winner">[],
): BandRow {
	const won = games.filter((g) => g.winner === "blue").length;
	return between(
		`K1 the side with +10 in ${pool}, % of games won`,
		(won * 100) / games.length,
		FAVOURITE.min,
		pool === "real" ? FAVOURITE.realMax : FAVOURITE.max,
	);
}
