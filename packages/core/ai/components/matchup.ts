import type { Role } from "@rift-legends/contracts";
import type { Champion } from "../../content/content-index";
import { SCALE } from "../../math/fixed";
import { min } from "../../math/int";
import { canAssign } from "../positions";

/** The rivals that can take `role` while the others still fill distinct lanes. */
function rivalsInRole(rivals: readonly Champion[], role: Role) {
	return rivals.filter(
		(rival) =>
			rival.positions.some((p) => p.role === role) &&
			canAssign(
				rivals.filter((c) => c !== rival),
				role,
			),
	);
}

/** `rivalsInRole` of each role, worked out the first time it is asked for. */
export function rivalsByRole(rivals: readonly Champion[]) {
	const known = new Map<Role, readonly Champion[]>();
	return (role: Role) => {
		let list = known.get(role);
		if (!list) {
			list = rivalsInRole(rivals, role);
			known.set(role, list);
		}
		return list;
	};
}

/** The worst matchup of the candidate against the rivals that can share its lane. */
export function worstMatchup(
	opponents: ReadonlyMap<string, number> | undefined,
	inRole: readonly Champion[],
): number {
	if (!opponents) return 0;
	let worst: number | undefined;
	for (const rival of inRole) {
		const value = opponents.get(rival.id) ?? 0;
		worst = worst === undefined ? value : min(worst, value);
	}
	return (worst ?? 0) * SCALE;
}
