import type { MatchView, PitTimers } from "@rift-legends/contracts";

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
