import { type CareerFinances, CONTRACT_VERSION } from "@rift-legends/contracts";
import { useCoreQuery } from "../core";

// What the career's screens read of the club's money (plan 30, U1).

export const financesQuery = (sessionId: number) =>
	({
		v: CONTRACT_VERSION,
		kind: "career.finances",
		sessionId,
		params: {},
	}) as const;

/** The shared rule of `career.finances` says which facts change it. */
export const useFinances = (session: number) =>
	useCoreQuery(financesQuery(session), { affectedBy: () => false });

/**
 * What the club can still pay in wages. In a league with a cap of its own both
 * count, so the lower of the two is the one that limits it.
 */
export function wageRoom({ left, wageCap, leagueCap }: CareerFinances) {
	const board = { by: "board", cap: wageCap.value, left: left.wages } as const;
	return leagueCap && leagueCap.left < board.left
		? ({ by: "league", cap: leagueCap.value, left: leagueCap.left } as const)
		: board;
}
