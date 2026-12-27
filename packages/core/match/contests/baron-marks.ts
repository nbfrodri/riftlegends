import type { Side } from "@rift-legends/contracts";
import type { MatchCause } from "../cause-keys";
import type { ConversionWindow } from "../conversion-window";

// The marks of a baron, of no points: they say why its takers went for it.

/** They had picked off a rival. */
export const PICKED: MatchCause = { key: "afterPick", points: 0 };
/** They were ahead in gold, which makes a side go more often after a pick (#2069). */
export const INVITED: MatchCause = { key: "pickGold", points: 0 };
/** As `INVITED`, for the first one after a won fight (#2073). */
export const RICHER: MatchCause = { key: "fightGold", points: 0 };
/** The rival jungler was dead, which makes a side go more often after a pick (#2073). */
export const UNGUARDED: MatchCause = { key: "junglerDown", points: 0 };

/** Why the side of `window` chose the baron, if it is the one that `taken` it. */
export const chosenMarks = (
	{ side, baron }: ConversionWindow,
	taken: { readonly side: Side; readonly steal?: unknown },
): readonly MatchCause[] =>
	baron && !taken.steal && taken.side === side ? baron.why : [];
