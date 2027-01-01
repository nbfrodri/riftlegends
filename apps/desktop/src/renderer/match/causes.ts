import type { MatchEvent } from "@rift-legends/contracts";

type Cause = MatchEvent["causes"][number];

/**
 * What moved an event, the weightiest first: the core lists its causes in no
 * order, with marks of no points among them.
 */
export const byWeight = (causes: readonly Cause[]) =>
	causes
		.filter(({ points }) => points !== 0)
		.sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
