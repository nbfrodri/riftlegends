import type { MatchEvent, MatchView, Side } from "@rift-legends/contracts";
import { eventSecond } from "./fight-phases";
import type { Lane } from "./rift-layout";

// Who took each fallen structure of the map and when (#2142), read from the
// same events as the log.

/** The events of `facts` played by `second`, newest first. */
export const eventsBy = (
	facts: MatchView["facts"],
	second: number,
): MatchEvent[] =>
	facts
		.filter((fact) => fact.type === "match.event")
		.filter((event) => eventSecond(event) <= second)
		.sort((a, b) => eventSecond(b) - eventSecond(a));

/** The event in which each structure of one side fell last, if it did. */
export interface Falls {
	/** `tier`: 1 the outer tower to 3 the base one. */
	tower: (lane: Lane, tier: number) => MatchEvent | undefined;
	inhibitor: (lane: Lane) => MatchEvent | undefined;
	/** The `index`th of the `down` nexus towers on the ground: first fallen first. */
	nexusTower: (index: number, down: number) => MatchEvent | undefined;
	nexus: () => MatchEvent | undefined;
}

/**
 * The falls of `side`'s structures among `events`, newest first. The map shows
 * how many nexus towers were down at the end of `minute`, so only the ones
 * fallen by then are matched with them.
 */
export function fallsOf(
	events: readonly MatchEvent[],
	side: Side,
	minute: number,
): Falls {
	const lost = events.filter((event) => event.side !== side);
	const nexusTowers = lost.filter(
		(event) =>
			event.kind === "tower" && event.tier === 4 && event.minute <= minute,
	);
	return {
		tower: (lane, tier) =>
			lost.find(
				(event) =>
					event.kind === "tower" &&
					event.zone === `lane-${lane}` &&
					event.tier === tier,
			),
		inhibitor: (lane) =>
			lost.find(
				({ kind, zone }) => kind === "inhibitor" && zone === `lane-${lane}`,
			),
		nexusTower: (index, down) => nexusTowers[down - 1 - index],
		nexus: () => lost.find(({ kind }) => kind === "nexus"),
	};
}
