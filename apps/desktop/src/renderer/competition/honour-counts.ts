import { HONOUR_EVENTS, type PastResult } from "@rift-legends/contracts";

/** The internationals first, then the leagues won most. */
export function countsOf(
	titles: readonly Pick<PastResult, "event" | "tournament">[],
): [tournament: string, count: number][] {
	return HONOUR_EVENTS.flatMap((event) => {
		const counts = new Map<string, number>();
		for (const title of titles)
			if (title.event === event)
				counts.set(title.tournament, (counts.get(title.tournament) ?? 0) + 1);
		return [...counts].sort(([, a], [, b]) => b - a);
	});
}
