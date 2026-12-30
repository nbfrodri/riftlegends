import { ROLES } from "@rift-legends/contracts";
import pros from "../../content/real/pro-leads.json";
import { max, min } from "../../math";
import { weighted } from "../../rng/helpers";
import { CONTEST_IDS, SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import { withMarks } from "../attribution/champion-weights";
import { killGold } from "../bounty";
import type { MatchCause } from "../cause-keys";
import { CONVERSION_TIME, type ConversionWindow } from "../conversion-window";
import { gameSecond } from "../player-state";
import { withPlayersOf } from "../players-after";
import { upAt } from "../presence";
import { type MatchState, other } from "../state";
import { killsOver } from "./chase";
import type { ContestEvent } from "./contest";
import { edge, outcome } from "./edge";

// The defenders who stand in the way of the winner who ends the game after a
// fight (#2073): the pros kill most of them as the first nexus tower falls.

const FELL: MatchCause = { key: "nexusDefence", points: 0 };

/**
 * How many defenders die to a winner who ends the game, of those `there` as the
 * first nexus tower falls, dead since the fight or up: a draw of the pros'.
 */
function deathsOf(state: MatchState, there: number, now: number) {
	const deaths = pros.closingDefenders[min(there, 4) - 1];
	if (!deaths) return 0;
	const { seed, game } = state.context;
	const key = [game, state.minute, CONTEST_IDS.nexusDefence, now];
	return weighted(createRng(deriveSeed(seed, SCOPES.match, ...key)), deaths);
}

/** Whether `event` takes a nexus tower, or the nexus once both are down. */
const atNexus = ({ kind, tier }: ContestEvent) =>
	kind === "nexus" || (kind === "tower" && tier === 4);

/**
 * The kills of the side of `window` as it reaches the nexus at second `now` of
 * the game: those the pros get of the defenders there, up or dead since the
 * fight, less the ones it has already killed since then.
 */
function defendersFall(
	state: MatchState,
	{ side, until }: ConversionWindow,
	now: number,
): ContestEvent | undefined {
	const rival = other(side);
	const up = upAt(state, now);
	const { players } = state[rival];
	const fell = ROLES.filter(
		(role) =>
			players[role].diedAt > until - CONVERSION_TIME &&
			!up[rival].includes(role),
	).length;
	const left = up[rival].length;
	const count = min(max(0, deathsOf(state, left + fell, now) - fell), left);
	if (count === 0) return undefined;
	const second = now - gameSecond(state.minute, 0);
	const contest = CONTEST_IDS.nexusDefence;
	const { kills, marks } = killsOver(state, side, count, second, up, contest);
	const { economy } = state.context.rules;
	const result = edge(state, "siege", {}, undefined, now);
	return {
		kind: "kill",
		side,
		zone: `base-${rival}`,
		second,
		kills,
		gold: { blue: 0, red: 0, [side]: killGold(kills, economy) },
		...withMarks(outcome(result, side), [FELL, ...marks]),
	};
}

/**
 * The `events` a contest or a window takes from `state`, with the defenders who
 * fall as the side that ends the game takes the first thing at the nexus, with
 * its siege or with a push of the minute. They spend once what both tell: the
 * kills do.
 */
export function withDefence(
	state: MatchState,
	events: ContestEvent[],
): ContestEvent[] {
	const { window } = state;
	const index = events.findIndex(
		(event) => event.side === window?.side && atNexus(event),
	);
	const taken = events[index];
	if (!taken || !window?.closing || window.defended) return events;
	const now = gameSecond(state.minute, taken.second);
	// They fall without what the events before it have spent.
	const before = events.slice(0, index).reduce(withPlayersOf, state);
	const fallen = defendersFall(before, window, now);
	if (!fallen) return events;
	const { spent: _, ...unspent } = taken;
	return [
		...events.slice(0, index),
		fallen,
		unspent,
		...events.slice(index + 1),
	];
}
