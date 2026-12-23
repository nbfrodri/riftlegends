import { CONTRACT_VERSION } from "@rift-legends/contracts";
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
