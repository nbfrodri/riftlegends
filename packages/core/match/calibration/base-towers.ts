import plays from "../../content/real/pro-plays.json";
import { f, histogram, tally } from "./band-math";
import type { BandRow } from "./bands";
import type { structureTakes } from "./takes";

type Take = ReturnType<typeof structureTakes>[number];

/** The tier of a base tower, the one before the inhibitor. */
const BASE = 3;

/** K19 (#1848): the base towers of a game, of both sides, next to the pros'. */
export function baseTowerRow(
	games: readonly { readonly takes: readonly Take[] }[],
): BandRow {
	const mine = tally(
		games.map((g) => g.takes.filter((take) => take.tier === BASE).length),
	);
	const pros = histogram(plays.baseTurrets.all);
	const variance = mine.variance / mine.games + pros.variance / pros.games;
	return {
		band: `K19 base towers per game (pro ${f(pros.mean, 2)})`,
		measured: f(mine.mean, 2),
		limit: `pro within 4 standard errors (${mine.games} games)`,
		holds: (mine.mean - pros.mean) ** 2 <= 16 * variance,
	};
}
