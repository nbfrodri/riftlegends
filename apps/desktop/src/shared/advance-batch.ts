export const INITIAL_BATCH = 2;

// Estimate the next request from completed series, including the cost of
// saving. Keep the old size on slow machines and cap growth in case a cheap
// best-of-one is followed by longer series before «Parar» can take effect.
export function nextBatch(
	facts: readonly { type: string }[],
	elapsedMs: number,
) {
	const played = facts.filter(
		({ type }) => type === "competition.seriesRecorded",
	).length;
	if (!played) return INITIAL_BATCH;
	return Math.max(
		INITIAL_BATCH,
		Math.min(4, Math.floor((200 * played) / elapsedMs)),
	);
}
