import { min } from "../../math/int";
import { lazy } from "../../test/lazy";
import { MATCH_CONTESTS, playMatch } from "../loop";
import { matchSetup } from "./setup";

type Game = ReturnType<typeof playMatch>;

/** The games of seeds `from` (included) to `to` (excluded). */
interface Part {
	readonly from: number;
	readonly to: number;
	readonly games: () => Game[];
}

/**
 * Games per part. Each part is played by a test of its own, so no test plays
 * the whole sample: 300 games took over the 5 s of a test on a busy runner
 * (#1475).
 */
const PART = 50;

/**
 * Whole games of the fictional setup with seeds 0 to `count` − 1, played on
 * first use in parts of `partSize` seeds.
 * `games` gives every part in seed order.
 */
export function sampleGames(count: number, partSize = PART) {
	if (!Number.isInteger(partSize) || partSize < 1)
		throw new RangeError("Expected a positive integer part size");
	const parts: Part[] = [];
	for (let from = 0; from < count; from += partSize) {
		const to = min(count, from + partSize);
		const games = lazy(() =>
			Array.from({ length: to - from }, (_, seed) =>
				playMatch(matchSetup({ seed: from + seed }), MATCH_CONTESTS),
			),
		);
		parts.push({ from, to, games });
	}
	return { parts, games: lazy(() => parts.flatMap((part) => part.games())) };
}
