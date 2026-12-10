import type { Role } from "@rift-legends/contracts";
import { MATCH_CONTESTS, playMatch } from "../loop";
import { scenario } from "./scenarios";

type Pool = Parameters<typeof scenario>[2];

/**
 * The role of the player of each pentakill in `games` games of `pool` from
 * seed `from`, with balanced sides: the same games as `sample`, without the
 * rest of what the calibration reads (K18).
 */
export function pentakillRoles(games: number, pool: Pool, from = 0): Role[] {
	return Array.from({ length: games }, (_, index) => {
		const { state, events } = playMatch(
			scenario(0, from + index, pool),
			MATCH_CONTESTS,
		);
		const roleOf = new Map(
			(["blue", "red"] as const).flatMap((side) =>
				Object.entries(state.context[side].players).map(
					([role, player]) => [player, role as Role] as const,
				),
			),
		);
		return events.flatMap((e) =>
			e.kills.flatMap(({ killer, multikill }) => {
				const role = roleOf.get(killer);
				return role && multikill === 5 ? [role] : [];
			}),
		);
	}).flat();
}
