import type { MatchEvent, Side } from "@rift-legends/contracts";
import pros from "../../content/real/pro-leads.json";
import { SCALE } from "../../math";
import { int, weighted } from "../../rng/helpers";
import type { Rng } from "../../rng/streams";
import { withMarks } from "../attribution/champion-weights";
import {
	CONVERSION_TIME,
	type ConversionWindow,
	leadAt,
	wonFight,
} from "../conversion-window";
import { gameSecond, killSecond } from "../player-state";
import type { MatchState } from "../state";
import {
	choiceStream,
	FIRST_SPANS,
	junglerDown,
	LATER_SPANS,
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
 * Counted as `RATE_GOT`: 1153 and 489, of the 1333 and 686 the pros would take
 * with those spans, that gold and those junglers. In the next 8,000 games, 0.98
 * and 0.97 times them, and the gold and the jungler do what they do there.
 */
export const PICK_GOT = { first: 8650, later: 7130 } as const;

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

/** The lone kill that is the last death of `events`, if it leaves its side with more players up out of the minute of a team fight, whose winner has chosen. */
function lonePick(state: MatchState, events: readonly MatchEvent[]) {
	const last = events
		.flatMap((event) => event.kills.map((kill) => killSecond(event, kill)))
		.reduce((a, b) => (a > b ? a : b), 0);
	const players = playersOf(state);
	const won = wonFight(players, last + 1);
	const alone = won?.last === last && won.since === last;
	if (!alone || (state.fought > 0 && last <= state.fought + CONVERSION_TIME))
		return undefined;
	const lead = leadAt(players, won.side, last);
	return lead > 0 ? { side: won.side, last, lead } : undefined;
}

/** The window of the side that picks off a rival in the `events` just applied to `state`, if it goes for the baron: it is there when the pros take it. */
export function pickBaron(
	state: MatchState,
	events: readonly MatchEvent[],
): ConversionWindow | null {
	const pick = lonePick(state, events);
	if (!pick || !objectiveUp(state, "baron", pick.last)) return null;
	const { side, last, lead } = pick;
	const rng = choiceStream(state, last, APART);
	if (!roll(rng, pickChance(state, side, last))) return null;
	const part = weighted(rng, pros.baronAfterPick.seconds);
	const at = last + part * PART + int(rng, 1, PART);
	const why = [
		PICKED,
		...(goldInvites(state, side) ? [INVITED] : []),
		...(junglerDown(state, side, last) ? [UNGUARDED] : []),
	];
	const baron = { goes: true, why };
	const there = { started: true, pit: true, picked: true, baron };
	return { side, at, until: at, lead, ...there };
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
