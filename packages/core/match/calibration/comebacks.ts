import type { MatchContent, Side } from "@rift-legends/contracts";
import { matchSetup } from "../fixtures/setup";
import { MATCH_CONTESTS, playMinute } from "../loop";
import { createMatch, type MatchSetup, other } from "../state";
import { gap } from "./band-math";
import type { Game } from "./bands";

// Comebacks and throws from a gap of total gold at minute 20, on the
// fictional content (F13, K4), by the pros' rule (`pace.comebacks`).

const CHECKPOINT = 20;
const LEAD = 3000;

/** The games of a sample 3,000 or more apart at minute 20, and how many the team behind won. */
export function comebackCounts(
	games: readonly Pick<Game, "goldAt20" | "winner">[],
) {
	const behind = games.filter(
		({ goldAt20 }) => gap(goldAt20.blue, goldAt20.red) >= LEAD,
	);
	const won = behind.filter(
		({ goldAt20, winner }) =>
			goldAt20.blue < goldAt20.red === (winner === "blue"),
	);
	return { trailed: behind.length, won: won.length };
}

/**
 * Plays only what the metric reads: the gold gap through the checkpoint, and
 * the rest of the game only for the games that were already decided by gold.
 * Same winners as `playMatch`, without snapshots or the tail of
 * the games that do not count.
 */
function playUntilDecided(setup: MatchSetup) {
	// Folds the minutes itself: a kill after the nexus stays, the winner is the same (#1991).
	let state = createMatch(setup);
	while (state.winner === null && state.minute < CHECKPOINT) {
		state = playMinute(state, MATCH_CONTESTS).state;
	}
	const gap = state.blue.gold - state.red.gold;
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
