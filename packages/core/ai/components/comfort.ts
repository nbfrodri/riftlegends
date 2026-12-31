import type { AiContent } from "@rift-legends/contracts";
import { SCALE } from "../../math/fixed";

type Player = AiContent["players"][number];

const byPool = new WeakMap<Player, Map<string, number>>();
const byMastery = new WeakMap<Player, Map<string, number>>();

const MAIN = 4 * SCALE;
/**
 * A main for a coach who reads mastery (#2256): real players master their
 * mains little more than their secondary picks (71 and 65 of 100, medians).
 */
const MASTERED_MAIN = 3 * SCALE;

/** Points per champion of a player, in the order the pools are read: mains, secondary, weak. */
function pointsOf(player: Player, main: number) {
	const points = new Map<string, number>();
	for (const id of player.weak) points.set(id, -4 * SCALE);
	for (const id of player.secondary) points.set(id, 2 * SCALE);
	for (const id of player.mains) points.set(id, main);
	return points;
}

export function comfort(
	player: Player | undefined,
	id: string,
	readsMastery = false,
): number {
	if (!player) return 0;
	const known = readsMastery ? byMastery : byPool;
	let points = known.get(player);
	if (!points) {
		points = pointsOf(player, readsMastery ? MASTERED_MAIN : MAIN);
		known.set(player, points);
	}
	return points.get(id) ?? 0;
}
