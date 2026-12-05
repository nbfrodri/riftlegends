import type { MatchEvent, Side } from "@rift-legends/contracts";
import { int } from "../../rng/helpers";
import type { Rng } from "../../rng/streams";
import type { MatchState } from "../state";

/** An event as a contest makes it; the loop adds the game and minute. */
export type ContestEvent = Omit<MatchEvent, "game" | "minute">;

/** A kind of contest the loop resolves when it is due, with its own RNG. */
export interface Contest {
	/** Fixed forever: it feeds the seed of the contest's stream. */
	readonly id: number;
	readonly due: (state: MatchState) => boolean;
	/**
	 * Seconds `[from, to)` of the minute the contest can happen in, when it is
	 * due: an objective that spawns or leaves within the minute (#904). None
	 * is the whole minute.
	 */
	readonly window?: (state: MatchState) => Window;
	/**
	 * `second` of the minute is the first draw of `rng`, taken by the loop to
	 * order the minute's contests; state already holds the earlier ones.
	 */
	readonly resolve: (
		state: MatchState,
		rng: Rng,
		second: number,
	) => ContestEvent[];
}

/** Seconds `[from, to)` of a minute. */
export type Window = readonly [from: number, to: number];

/**
 * The second of the minute a contest happens at, from the first draw of its
 * stream (0–59) taken into its `window` (plan 35, O6): no new draw, and the
 * whole minute keeps the draw as it is.
 */
export function windowSecond(draw: number, [from, to]: Window) {
	const scaled = draw * (to - from);
	return from + (scaled - (scaled % 60)) / 60;
}

/** True with `chance` per 10,000. */
export const roll = (rng: Rng, chance: number) => int(rng, 0, 9999) < chance;

/** `amount` of gold to `side` and none to the other. */
export const paid = (side: Side, amount: number) =>
	side === "blue" ? { blue: amount, red: 0 } : { blue: 0, red: amount };
