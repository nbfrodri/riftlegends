import type { MatchContent, Side } from "@rift-legends/contracts";
import { matchSetup } from "../fixtures/setup";
import { MATCH_CONTESTS, playMinute } from "../loop";
import { createMatch, type MatchSetup, other } from "../state";

// Comebacks and throws from a gold gap at minute 20, on the fictional
// content (F13, K4).

const CHECKPOINT = 20;
const LEAD = 3000;

/**
 * Plays only what the metric reads: the gold gap through the checkpoint, and
 * the rest of the game only for the games that were already decided by gold.
 * Same events and winners as `playMatch`, without snapshots or the tail of
 * the games that do not count.
 */
function playUntilDecided(setup: MatchSetup) {
	let state = createMatch(setup);
	let gap = 0;
	while (state.winner === null && state.minute < CHECKPOINT) {
		const next = playMinute(state, MATCH_CONTESTS);
		for (const event of next.events) {
			if (event.minute <= CHECKPOINT) gap += event.gold.blue - event.gold.red;
		}
		state = next.state;
	}
	const decided = state.minute >= CHECKPOINT && (gap >= LEAD || gap <= -LEAD);
	if (decided) {
		while (state.winner === null) {
			state = playMinute(state, MATCH_CONTESTS).state;
		}
	}
	return { gap, state, counted: decided };
}

/**
 * Games of seeds `0..seeds` where one side led by 3,000 gold at minute 20:
 * how often the trailing side won, and the leader lost. With `side`, only
 * the games where that side trailed or led.
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
export function comebacks(match: MatchContent, seeds: number, side?: Side) {
	let trailed = 0;
	let led = 0;
	let comebacks = 0;
	let throws = 0;
	for (let seed = 0; seed < seeds; seed++) {
		const { gap, state, counted } = playUntilDecided(
			matchSetup({ seed, match }),
		);
		if (!counted) continue;
		const leader = gap > 0 ? "blue" : "red";
		if (side === undefined || side === other(leader)) {
			trailed++;
			if (state.winner !== leader) comebacks++;
		}
		if (side === undefined || side === leader) {
			led++;
			if (state.winner !== leader) throws++;
		}
	}
	return { trailed, led, comebacks, throws };
}
