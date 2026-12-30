import early from "../content/real/pro-early.json";
import { SCALE } from "../math";
import { idiv } from "../math/int";

// When the early plays come (#1301): the pros gank and skirmish more and more
// from 2:00 to 14:00, and kill their laner less and less (`pro-early.json`).
// How many there are in all is each play's own chance.

/** The minute of the game that starts at 2:00. */
export const FIRST_EARLY_MINUTE = 3;

/**
 * How often one of those plays comes in `minute` of the game, per 10,000 of
 * its mean over the twelve from 2:00 to 14:00: none out of them.
 */
export function earlyShape(
	play: "ganks" | "skirmishes" | "laneKills",
	minute: number,
): number {
	const counts = early[play];
	const total = counts.reduce((sum, n) => sum + n, 0);
	const own = counts[minute - FIRST_EARLY_MINUTE] ?? 0;
	return idiv(own * counts.length * SCALE, total);
}
