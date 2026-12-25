import { ROLES, type Role } from "@rift-legends/contracts";
import type { Champion } from "../content/content-index";

/** Can all prior picks occupy distinct lanes while the candidate takes this role? */
export function canAssign(
	picks: readonly Champion[],
	role: Role,
	complete?: (used: ReadonlySet<Role>) => boolean,
): boolean {
	const used = new Set<Role>([role]);
	function place(i: number): boolean {
		const pick = picks[i];
		if (!pick) return complete?.(used) ?? true;
		for (const { role } of pick.positions) {
			if (used.has(role)) continue;
			used.add(role);
			if (place(i + 1)) return true;
			used.delete(role);
		}
		return false;
	}
	return place(0);
}

/**
 * The pick in each lane: a lane it plays for all of them, or, when they do not
 * fit, the lanes in order.
 */
export function lanesOf(
	picks: readonly Champion[],
): ReadonlyMap<Role, Champion> {
	const lanes = new Map<Role, Champion>();
	const place = (i: number): boolean => {
		const pick = picks[i];
		if (!pick) return true;
		return pick.positions.some(({ role }) => {
			if (lanes.has(role)) return false;
			lanes.set(role, pick);
			return place(i + 1) || !lanes.delete(role);
		});
	};
	if (place(0)) return lanes;
	return new Map(picks.map((pick, i) => [ROLES[i] as Role, pick]));
}
