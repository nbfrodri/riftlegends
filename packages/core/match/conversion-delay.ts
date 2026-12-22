import type { MatchEvent } from "@rift-legends/contracts";
import plays from "../content/real/pro-plays.json";
import towers from "../content/real/pro-towers.json";
import { min } from "../math";
import { int, weighted } from "../rng/helpers";
import { CONTEST_IDS, SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";

/**
 * Of the pro fights won by 1, 2 and 3 or more that the winner converted, the
 * seconds from the last death to his first objective: index 0 is 1 s
 * (`pro-plays.json`, `conversionDelays`; #1396).
 */
const DELAYS = plays.conversionDelays;

/**
 * Of the pro fights won with the loser's base open, the same seconds by
 * 5-second span: 1–5 s, 6–10 s and so on (`pro-towers.json`,
 * `openBaseDelays`; #1848). Half come within 7 s, against 20–26 s with it
 * closed: the nexus is right there.
 */
const OPEN_BASE = towers.openBaseDelays;
const SPAN = 5;

/**
 * Seconds from the last kill of a won fight to the first attempt of its
 * window, drawn from the pros' for the fight's margin (deaths of the loser
 * over the winner's, 3 and more alike) on its own stream (plan 45, #1396).
 * With the loser's base `open`, from the pros' with it open, any margin
 * alike: a span, then a second in it (#1848).
 */
export function conversionDelay(
	context: { readonly seed: number; readonly game: number },
	event: MatchEvent,
	winnerPlayers: ReadonlySet<string>,
	open: boolean,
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
	if (open) return 1 + SPAN * weighted(rng, OPEN_BASE) + int(rng, 0, SPAN - 1);
	return 1 + weighted(rng, delays);
}
