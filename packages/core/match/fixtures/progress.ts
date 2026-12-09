import { ROLES, type Role, type Side } from "@rift-legends/contracts";
import type { MatchState } from "../state";

/** `state` with the experience and the gold (earned and banked) of one player set (#338). */
export function progressed(
	state: MatchState,
	side: Side,
	role: Role,
	{ xp, gold }: { xp?: number; gold?: number },
): MatchState {
	const index = ROLES.indexOf(role);
	const own = state[side];
	return {
		...state,
		[side]: {
			...own,
			xp: own.xp.map((value, i) =>
				i === index && xp !== undefined ? xp : value,
			),
			paid: own.paid.map((value, i) =>
				i === index && gold !== undefined ? gold : value,
			),
			banked: own.banked.map((value, i) =>
				i === index && gold !== undefined ? gold : value,
			),
		},
	};
}

/** `state` with every player of both sides at `level` (#338). */
export function leveled(state: MatchState, level: number): MatchState {
	const xp =
		level <= 1
			? 0
			: (state.context.rules.experience.levels[level - 2] as number);
	const side = (which: Side) => ({
		...state[which],
		xp: ROLES.map(() => xp),
	});
	return { ...state, blue: side("blue"), red: side("red") };
}
