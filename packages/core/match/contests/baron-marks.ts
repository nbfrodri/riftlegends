import type { Side } from "@rift-legends/contracts";
import type { MatchCause } from "../cause-keys";
import type { ConversionWindow } from "../conversion-window";
import { inhibitorDown, type MatchState, other } from "../state";
import { junglerDown } from "./baron-choice";
import { baronOrder, goldInvites, goldInvitesWinner } from "./baron-gold";
import type { Objective } from "./objectives";

// The marks of a baron, of no points: they say why its takers went for it.

/** They had picked off a rival. */
const PICKED: MatchCause = { key: "afterPick", points: 0 };
/** They were ahead in gold, which makes a side go more often after a pick (#2069). */
const INVITED: MatchCause = { key: "pickGold", points: 0 };
/** As `INVITED`, for the first one after a won fight (#2073). */
const RICHER: MatchCause = { key: "fightGold", points: 0 };
/** The rival jungler was dead, which makes a side go more often after a pick (#2073). */
const UNGUARDED: MatchCause = { key: "junglerDown", points: 0 };

interface Taken {
	readonly side: Side;
	readonly steal?: unknown;
}

/** The marks, if the side that picked off a rival, `window`'s, took the baron it went for. */
export function pickMarks(
	state: MatchState,
	{ side: picker, picked = 0 }: ConversionWindow,
	{ side, steal }: Taken,
) {
	if (steal || side !== picker) return [];
	return [
		PICKED,
		...(goldInvites(state, side) ? [INVITED] : []),
		...(junglerDown(state, side, picked) ? [UNGUARDED] : []),
	];
}

/** The marks, if the winner of a fight took at `at` the first baron, the rival's base shut. */
export function fightMarks(
	state: MatchState,
	kind: Objective,
	{ side, steal }: Taken,
	at: number,
) {
	const chose =
		kind === "baron" && !steal && !inhibitorDown(state[other(side)], at);
	return chose &&
		baronOrder(state) === "first" &&
		goldInvitesWinner(state, side)
		? [RICHER]
		: [];
}
