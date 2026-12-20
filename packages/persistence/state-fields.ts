// What the state migrations share: they add fields a saved state lacked.

/**
 * `state` with `fields` added when it lacks `key`. An empty state, one that is
 * not an object or one that has `key` already is returned as it is.
 */
export function withFields(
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
