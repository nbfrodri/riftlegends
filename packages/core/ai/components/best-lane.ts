import type { Role } from "@rift-legends/contracts";
import type { Champion } from "../../content/content-index";
import type { Lane } from "../lanes";
import { worstMatchup } from "./matchup";

/** What a champion scores in one lane. */
export interface LanePoints {
	meta: number;
	comfort: number;
	matchup: number;
	keep: number;
}

export const lanePoints = (): LanePoints => ({
	meta: 0,
	comfort: 0,
	matchup: 0,
	keep: 0,
});

/**
 * Fills `points` with the lane of the best total, or with zeros without lanes.
 * It uses one lane's breakdown: combining the best tier in one lane with a main
 * or a counter in another would explain an impossible pick. The record is
 * reused, so scoring every free champion creates none.
 */
export function readBestLane(
	points: LanePoints,
	lanes: readonly Lane[],
	rivalsIn: (role: Role) => readonly Champion[],
	keep: ((role: Role) => number) | undefined,
) {
	let best = Number.MIN_SAFE_INTEGER;
	points.meta = points.comfort = points.matchup = points.keep = 0;
	for (const lane of lanes) {
		const matchup = worstMatchup(lane.row, rivalsIn(lane.role));
		const keepPoints = keep?.(lane.role) ?? 0;
		const total = lane.meta + lane.comfort + matchup + keepPoints;
		if (total > best) {
			points.meta = lane.meta;
			points.comfort = lane.comfort;
			points.matchup = matchup;
			points.keep = keepPoints;
			best = total;
		}
	}
}
