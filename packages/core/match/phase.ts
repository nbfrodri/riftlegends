import type { MatchEvent } from "@rift-legends/contracts";
import type { MatchState } from "./state";

/** Minutes of the game clock the mid and late games start at. */
export const MID_GAME = 14;
const LATE_GAME = 26;

/**
 * Last minute, 14:00 to 15:00, in which the outer towers lose their plates in
 * the lanes: from 15:00 the pushes and the sieges take over (#2028).
 */
export const LAST_LANE_PLATES = 15;

/**
 * The phase of the minute being played, on the clock of the game: simulation
 * minute 1 is played from 0:00, so the mid game starts at 14:00 in minute 15
 * and the late one at 26:00 in minute 27 (#1905).
 */
export const phaseOf = ({ minute }: Pick<MatchState, "minute">) => {
	const elapsed = minute - 1;
	return elapsed < MID_GAME ? "early" : elapsed < LATE_GAME ? "mid" : "late";
};

/** Whether a side only took plates in its lane, before the sieges begin (#2028). */
export const isLanePlates = ({
	kind,
	minute,
}: Pick<MatchEvent, "kind" | "minute">) =>
	kind === "siege" && minute <= LAST_LANE_PLATES;
