import type { MatchState } from "./state";

/** Minutes of the game clock the mid and late games start at. */
export const MID_GAME = 14;
const LATE_GAME = 26;

/**
 * The phase of the minute being played, on the clock of the game: simulation
 * minute 1 is played from 0:00, so the mid game starts at 14:00 in minute 15
 * and the late one at 26:00 in minute 27 (#1905).
 */
export const phaseOf = ({ minute }: Pick<MatchState, "minute">) => {
	const elapsed = minute - 1;
	return elapsed < MID_GAME ? "early" : elapsed < LATE_GAME ? "mid" : "late";
};
