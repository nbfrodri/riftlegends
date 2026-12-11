import type { MatchEvent } from "@rift-legends/contracts";
import timelines from "../content/real/timelines.json";
import { min } from "../math";
import { weighted } from "../rng/helpers";
import { CONTEST_IDS, SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";

/**
 * Of the pro fights won by 1, 2 and 3 or more that the winner converted, the
 * seconds from the last death to his first objective: index 0 is 1 s
 * (`timelines.json`, K20 `delays`; #1396).
 */
const DELAYS = timelines.bands.k20.map((band) => band.delays);

/**
 * Seconds from the last kill of a won fight to the first attempt of its
 * window, drawn from the pros' for the fight's margin (deaths of the loser
 * over the winner's, 3 and more alike) on its own stream (plan 45, #1396).
 */
export function conversionDelay(
	context: { readonly seed: number; readonly game: number },
	event: MatchEvent,
	winnerPlayers: ReadonlySet<string>,
): number {
	const winnerDeaths = event.kills.filter((k) =>
		winnerPlayers.has(k.victim),
	).length;
	const margin = min(3, event.kills.length - 2 * winnerDeaths);
	const delays = DELAYS[(margin < 1 ? 1 : margin) - 1] ?? [];
	const rng = createRng(
		deriveSeed(
			context.seed,
			SCOPES.match,
			context.game,
			event.minute,
			CONTEST_IDS.conversionDelay,
			event.second,
		),
	);
	return 1 + weighted(rng, delays);
}
