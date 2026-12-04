import type { MatchView, Side } from "@rift-legends/contracts";

/** Game seconds the map keeps a steal marked on its pit (#1015). */
const STEAL_MARK_SECONDS = 45;

export interface Stolen {
	pit: "baron" | "dragon";
	/** The side that stole it. */
	side: Side;
}

/** The latest steal still marked on the map at `second` of the game (#1015). */
export function stealAt(
	facts: MatchView["facts"],
	second: number,
): Stolen | undefined {
	let found: (Stolen & { at: number }) | undefined;
	for (const fact of facts) {
		if (fact.type !== "match.event" || !fact.steal) continue;
		const at = (fact.minute - 1) * 60 + fact.second;
		if (at > second || second - at >= STEAL_MARK_SECONDS) continue;
		if (found && found.at > at) continue;
		const pit = fact.zone === "dragon-pit" ? "dragon" : "baron";
		found = { pit, side: fact.side, at };
	}
	return found && { pit: found.pit, side: found.side };
}
