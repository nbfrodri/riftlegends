import type { Competition } from "@rift-legends/contracts";
import type { SeriesStage } from "../match/mental";
import type { Bracket } from "./bracket";

/**
 * The stage a season series plays under in the mental layer (F7, F9; #760),
 * read from the format as data:
 * - every series of an `international` competition is `international`;
 * - a league stage without a bracket (round robin, groups, Swiss) is `regular`;
 * - in a league bracket, the series that crowns its winner is the `final`: the
 *   grand final (and its reset) of a double elimination, or the last round of
 *   a single elimination with more than one series. Every other bracket series
 *   is `playoffs`, so brackets that crown nobody (one-series play-in steps,
 *   ladders and Road to MSI, which have no grand final) never have a final.
 */
export function seriesStage(
	kind: Competition["kind"],
	bracket: Bracket | undefined,
	fixture: string,
): SeriesStage {
	if (kind === "international") return "international";
	if (!bracket) return "regular";
	const { matches } = bracket;
	const grandFinal = matches.some(({ side }) => side === "final");
	const crowning = grandFinal
		? matches.some(
				({ id, side }) =>
					id === fixture && (side === "final" || side === "reset"),
			)
		: !bracket.upperChampion &&
			matches.length > 1 &&
			matches.at(-1)?.id === fixture;
	return crowning ? "final" : "playoffs";
}
