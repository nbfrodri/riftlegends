// The v6 migration of a career's state (plan 14 §6, #1097): the sacking option
// is off and was not chosen, so the career can turn it on once. A state that
// has the option already is returned as it is, so it does nothing twice.

/** The state's JSON with `sacking` and `sackingChosen`, which it lacked. */
export const withSackingOption = (state: string): string =>
	withFields(state, "sacking", { sacking: false, sackingChosen: false });

// The v7 migration (plan 14 §6, #1098): the board keeps the verdicts of the
// seasons before this one and, once it sacks the user, why. A career saved
// before has no history and nobody sacked. A state that has them is returned
// as it is, so it does nothing twice.

/** The state's JSON with `history` and `sacked`, which it lacked. */
export const withBoardHistory = (state: string): string =>
	withFields(state, "history", { history: [], sacked: null });

// The v14 migration (plan 14 §6, #1101): the open offers of other clubs and
// the closed seasons the reputation reads. A career saved before has no offer
// open and no closed season kept, so its reputation starts from its club. A
// state that has them is returned as it is, so it does nothing twice.

/** The state's JSON with `offers` and `records`, which it lacked. */
export const withOffers = (state: string): string =>
	withFields(state, "offers", { offers: [], records: [] });

// The v15 migration (plan 29, #1438): the staff positions the manager set,
// by team; any other team holds the positions its AI gives it. A career saved
// before has none set. A state that has them is returned as it is.

/** The state's JSON with `staffPositions`, which it lacked. */
export const withStaffPositions = (state: string): string =>
	withFields(state, "staffPositions", { staffPositions: {} });

/**
 * `state` with `fields` added when it lacks `key`. An empty state, one that is
 * not an object or one that has `key` already is returned as it is.
 */
function withFields(
	state: string,
	key: string,
	fields: Record<string, unknown>,
): string {
	if (state === "") return state;
	const saved: unknown = JSON.parse(state);
	if (typeof saved !== "object" || saved === null || Array.isArray(saved))
		return state;
	if (key in saved) return state;
	return JSON.stringify({ ...saved, ...fields });
}
