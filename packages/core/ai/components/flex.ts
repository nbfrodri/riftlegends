import { ROLES, type Role } from "@rift-legends/contracts";
import type { Champion, Roster } from "../../content/content-index";
import { SCALE } from "../../math/fixed";
import { canAssign } from "../positions";
import { comfort } from "./comfort";

/** The points of a champion that `options` trusted roles can use. */
export const flexPoints = (options: number) =>
	options > 1 ? (options - 1) * 2 * SCALE : 0;

/** Whether each role from `left[i]` on can take its own champion of its pool. */
function canFill(
	left: readonly Role[],
	pools: ReadonlyMap<Role, readonly string[]>,
	used: Set<string>,
	i = 0,
): boolean {
	const role = left[i];
	if (!role) return true;
	for (const id of pools.get(role) ?? []) {
		if (used.has(id)) continue;
		used.add(id);
		if (canFill(left, pools, used, i + 1)) return true;
		used.delete(id);
	}
	return false;
}

/**
 * Flex points of each candidate of one decision: can all five players take
 * distinct champions from their pools, keeping every locked allied pick, with
 * the candidate in each of two or more trusted roles? The pools without the
 * unavailable champions are read once; each candidate only drops itself.
 */
export function flexFor(
	allies: readonly Champion[],
	roster: Roster | undefined,
	unavailable: ReadonlySet<string>,
): (candidate: Champion, positions: readonly Role[]) => number {
	if (!roster || roster.size !== ROLES.length) return () => 0;
	const open = new Map<Role, string[]>();
	for (const [role, player] of roster) {
		open.set(
			role,
			[...player.mains, ...player.secondary].filter(
				(id) => !unavailable.has(id),
			),
		);
	}
	return (candidate, positions) => {
		if (positions.length < 2) return 0;
		const trusted = positions.filter(
			(role) => comfort(roster.get(role), candidate.id) > 0,
		);
		if (trusted.length < 2) return 0;
		const pools = new Map<Role, readonly string[]>();
		for (const [role, ids] of open) {
			pools.set(
				role,
				ids.includes(candidate.id)
					? ids.filter((id) => id !== candidate.id)
					: ids,
			);
		}
		const canFillRemaining = (assigned: ReadonlySet<Role>) =>
			canFill(
				ROLES.filter((role) => !assigned.has(role)),
				pools,
				new Set(),
			);
		const options = trusted.filter((role) =>
			canAssign(allies, role, canFillRemaining),
		).length;
		return flexPoints(options);
	};
}
