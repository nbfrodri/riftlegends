import type {
	Drake,
	MatchEvent,
	MatchView,
	PitTimers,
} from "@rift-legends/contracts";
import { eventSecond } from "./fight-phases";

type Pit = keyof PitTimers;

const PIT_OF: Readonly<Record<string, Pit>> = {
	dragon: "dragon",
	elder: "dragon",
	grub: "baron",
	herald: "baron",
	baron: "baron",
};

/**
 * What each pit holds next at `second` of the replay (#886). The map of
 * `index` holds until something in a pit falls during that minute; from then
 * on that pit reads the next minute's map, so the timer starts with the take.
 * Games recorded before the timers have none.
 */
export function pitsAt(
	match: MatchView,
	index: number,
	second: number,
): PitTimers | undefined {
	const current = match.snapshots[index];
	const pits = current?.pits;
	const after = match.snapshots[index + 1]?.pits;
	if (!pits || !after) return pits;
	const start = current.minute * 60;
	const fell = new Set<Pit>();
	for (const fact of match.facts) {
		if (fact.type !== "match.event") continue;
		const pit = PIT_OF[fact.kind];
		const at = (fact.minute - 1) * 60 + fact.second;
		if (pit && at >= start && at <= second) fell.add(pit);
	}
	return {
		dragon: fell.has("dragon") ? after.dragon : pits.dragon,
		baron: fell.has("baron") ? after.baron : pits.baron,
	};
}

/** The last event of `events`, newest first, in which `pit` lost what it held. */
export const lastTaken = (events: readonly MatchEvent[], pit: Pit) =>
	events.find(({ kind }) => PIT_OF[kind] === pit);

/** What the dragon pit tells of the types to come; nothing in older logs. */
export interface DrakesAhead {
	/** The next dragon's. */
	next?: Drake;
	/** The one the map has taken, of every dragon left and of the soul. */
	map?: Drake;
}

/**
 * The dragon types known at `second` of the replay (plan 35, O16): the next
 * dragon's, as the pit shows it before it spawns, and from the second one
 * taken on, the map's. They are read from the dragons the game took, since
 * the core keeps their order to itself: one nobody takes has no type.
 */
export function drakesAhead(
	facts: MatchView["facts"],
	second: number,
): DrakesAhead {
	const dragons = facts.filter(
		(fact): fact is Extract<typeof fact, MatchEvent> =>
			fact.type === "match.event" && fact.kind === "dragon",
	);
	const taken = dragons.filter((event) => eventSecond(event) <= second).length;
	const map = taken >= 2 ? dragons[2]?.drake : undefined;
	const next = dragons[taken]?.drake ?? map;
	return { ...(next && { next }), ...(map && { map }) };
}
