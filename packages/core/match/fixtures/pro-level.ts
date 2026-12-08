import type { Role } from "@rift-legends/contracts";
import timelines from "../../content/real/timelines.json";

/**
 * The median pro level of a role at a second of the game (#527), capped at
 * 18: realistic levels for tests that build deaths by hand. The game levels
 * each player with his experience (#338).
 */
export function proLevel(role: Role, second: number): number {
	const minutes = timelines.levelCurve[role];
	const minute = (second - (second % 60)) / 60;
	const tenths = minutes[minute < minutes.length ? minute : minutes.length - 1];
	const level = ((tenths ?? 10) - ((tenths ?? 10) % 10)) / 10;
	return level > 18 ? 18 : level;
}
