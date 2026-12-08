import type { MatchContent, MatchEvent, Side } from "@rift-legends/contracts";
import type { Slot } from "./economy";

/**
 * Experience and level of each player (plan 08, #338): it farms by role
 * every minute alive, and kills, assists and objectives add to it.
 */

type Experience = MatchContent["rules"]["experience"];

/** Highest level of a champion. */
export const MAX_LEVEL = 18;

/** Level of a player with `xp` experience: 1 plus each level of the table it reaches. */
export function levelOf(_xp: number, _levels: Experience["levels"]): number {
	return 0;
}

/**
 * Experience each player earned in one event, by side and role, without the
 * farm of the minute: kills and assists by the victim's level, objectives to
 * the five of the side that took them.
 */
export function experienceOfEvent(
	_event: MatchEvent,
	_slots: ReadonlyMap<string, Slot>,
	_experience: Experience,
	_levelOf: (player: string) => number,
): Record<Side, number[]> {
	return { blue: [], red: [] };
}
