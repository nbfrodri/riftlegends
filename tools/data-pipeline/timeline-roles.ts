import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import type { Role } from "./attributes.ts";
import type { GameDigest } from "./timelines.ts";

/**
 * Which timeline participant played each role of a scoreboard game (review
 * of #1344). Participants 1-5 are blue and 6-10 red, usually in role order,
 * but not always: each side is checked against the scoreboard by the final
 * CS of every participant, re-mapped by CS when that is unambiguous, and
 * dropped otherwise.
 */

const roles: readonly Role[] = ["top", "jungle", "mid", "bot", "support"];
/** The last frame can trail the scoreboard by a creep or two. */
const csTolerance = 2;

type Game = RealSnapshot["games"][number];
/** The participant of each role on one side, or null when CS cannot place it. */
type SideMap = Partial<Record<Role, number>> | null;

export interface RoleMap {
	/** Blue, then red. */
	sides: [SideMap, SideMap];
	/** Sides placed by CS out of role order. */
	remapped: number;
	/** Sides that CS could not place. */
	dropped: number;
}

function placeSide(
	game: Game,
	csEnd: readonly number[] | null,
	side: 0 | 1,
): { map: SideMap; remapped: boolean } {
	const team = game.teams[side]?.id;
	const lines = game.lines.filter((line) => line.team === team && line.role);
	const unique = new Set(lines.map((line) => line.role)).size === lines.length;
	if (!csEnd || !unique || lines.some((line) => line.cs === undefined))
		return { map: null, remapped: false };
	const pids = [1, 2, 3, 4, 5].map((n) => side * 5 + n);
	const fits = (pid: number, cs: number) =>
		Math.abs((csEnd[pid - 1] ?? Number.NaN) - cs) <= csTolerance;
	const inOrder: Partial<Record<Role, number>> = {};
	for (const line of lines) {
		const role = line.role as Role;
		inOrder[role] = side * 5 + roles.indexOf(role) + 1;
	}
	if (
		lines.every((line) => fits(inOrder[line.role as Role] ?? 0, line.cs ?? 0))
	)
		return { map: inOrder, remapped: false };
	const byCs: Partial<Record<Role, number>> = {};
	for (const line of lines) {
		const [only, ...others] = pids.filter((pid) => fits(pid, line.cs ?? 0));
		if (only === undefined || others.length)
			return { map: null, remapped: false };
		byCs[line.role as Role] = only;
	}
	const distinct = new Set(Object.values(byCs)).size === lines.length;
	return distinct
		? { map: byCs, remapped: true }
		: { map: null, remapped: false };
}

export function rolesOf(game: Game, digest: GameDigest): RoleMap {
	const blue = placeSide(game, digest.players.csEnd, 0);
	const red = placeSide(game, digest.players.csEnd, 1);
	const placed = [blue, red];
	return {
		sides: [blue.map, red.map],
		remapped: placed.filter(({ remapped }) => remapped).length,
		dropped: placed.filter(({ map }) => map === null).length,
	};
}
