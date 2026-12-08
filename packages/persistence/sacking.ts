// The v6 migration of a career's state (plan 14 §6, #1097): the sacking option
// is off and was not chosen, so the career can turn it on once. A state that
// has the option already is returned as it is, so it does nothing twice.

/** The state's JSON with `sacking` and `sackingChosen`, which it lacked. */
export const withSackingOption = (state: string): string => {
	if (state === "") return state;
	const saved: unknown = JSON.parse(state);
	if (typeof saved !== "object" || saved === null || Array.isArray(saved))
		return state;
	if ("sacking" in saved) return state;
	return JSON.stringify({ ...saved, sacking: false, sackingChosen: false });
};
