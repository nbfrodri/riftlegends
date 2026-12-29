import type { MatchEvent, Side } from "@rift-legends/contracts";
import pros from "../../content/real/pro-leads.json";
import { SCALE } from "../../math";
import { int, weighted } from "../../rng/helpers";
import type { Rng } from "../../rng/streams";
import { withMarks } from "../attribution/champion-weights";
import { choiceAt, choiceIn } from "../choices";
import { type ConversionWindow, leadAt } from "../conversion-window";
import { gameSecond } from "../player-state";
import type { MatchState } from "../state";
import {
	choiceStream,
	FIRST_SPANS,
	junglerDown,
	LATER_SPANS,
	LEAVES,
	playersOf,
	spanOf,
} from "./baron-choice";
import { baronOrder, byPickersGold, goldInvites } from "./baron-gold";
import { chosenMarks, INVITED, PICKED, UNGUARDED } from "./baron-marks";
import { type ContestEvent, roll } from "./contest";
import { contestPit, objectiveUp } from "./objectives";
import { shareScaled } from "./odds";
import { drawFor } from "./siege-chances";

// The side that picks off a rival goes for the baron that is up or leaves it
// (#2073): it chooses once per kill, as it falls, by the minute, its gold and
// whether it was the jungler (`pro-leads.json`). The rival killing one back or
// being level again by then does not stop it: the pros' share counts those too.

/**
 * Barons taken for each lone kill whose side goes for one, per 10,000
 * (`drawFor`): the rival may win the pit.
 *
 * Counted as the pros' in 16,000 games of the real pool (seeds 404,000 to
 * 419,999): 2590 and 1081 with 8650 and 7130, 0.973 and 0.942 times what the
 * pros would take with those spans, that gold and those junglers. Counted again
 * with the gold of #1301 (850,000 to 865,999): 3198, 1.006 times with the first,
 * so it stays.
 */
export const PICK_GOT = { first: 8420, later: 6720 } as const;

/** Seconds in each part of `seconds` of the pros' picks. */
const PART = 10;

/** Keeps its stream apart from the choice after a fight that ends that second and from the elder's. */
const APART = [2];

/** Chance, per 10,000, that `side` goes for the baron after a lone kill at second `at`: the pros' share, by its gold and whether it was the jungler. */
export function pickChance(state: MatchState, side: Side, at: number) {
	const order = baronOrder(state);
	const starts = order === "first" ? FIRST_SPANS : LATER_SPANS;
	const counts = pros.baronAfterPick[order][spanOf(starts, at)] ?? [];
	const rest = byPickersGold(state, side, drawFor(counts));
	const down = junglerDown(state, side, at) ? 1 : 0;
	const share = shareScaled(rest, down, pros.baronAfterPick.junglerBp);
	return drawFor([share, SCALE], PICK_GOT[order]);
}

/**
 * The window `state` goes on with after the `events` just applied to it: the
 * one of the side that picks off a rival in them, if it goes for the baron,
 * which is there when the pros take it; the last choice stands, so with that
 * kill the ones before it are over. If the kill turns out to be part of a fight
 * nobody wins, nobody chose. A siege that ends the game goes on.
 */
export function pickBaron(
	state: MatchState,
	events: readonly MatchEvent[],
): ConversionWindow | null {
	const over =
		state.window?.picked && choiceAt(state, state.window.at)?.team !== false;
	const window = over ? null : state.window;
	const pick = choiceIn(state, events);
	if (!pick || pick.team || window?.through) return window;
	const { side, at: last } = pick;
	const rng = choiceStream(state, last, APART);
	if (!roll(rng, pickChance(state, side, last)))
		return window && !window.picked ? { ...window, baron: LEAVES } : null;
	const part = weighted(rng, pros.baronAfterPick.seconds);
	const at = last + part * PART + int(rng, 1, PART);
	const why = [
		PICKED,
		...(goldInvites(state, side) ? [INVITED] : []),
		...(junglerDown(state, side, last) ? [UNGUARDED] : []),
	];
	const lead = leadAt(playersOf(state), side, last);
	const there = { started: true, pit: true, picked: true };
	return { side, at, until: at, lead, ...there, baron: { goes: true, why } };
}

/** The baron the side of `window` picked off a rival for, at second `at` of the game: either side may take it, or nobody if it is already gone. */
export function pickedPit(
	state: MatchState,
	window: ConversionWindow,
	rng: Rng,
	at: number,
): ContestEvent[] {
	if (!objectiveUp(state, "baron", at)) return [];
	const second = at - gameSecond(state.minute, 0);
	const taken = contestPit(state, "baron", rng, second);
	return [withMarks(taken, chosenMarks(window, taken))];
}
