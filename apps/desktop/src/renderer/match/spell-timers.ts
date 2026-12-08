import type { MapSnapshot, MatchView, Spell } from "@rift-legends/contracts";

/** A summoner spell and the seconds until it is ready; undefined while ready. */
export interface SpellTimer {
	id: Spell;
	readyIn?: number;
}

/** A player's ultimate and the seconds until it is ready; empty while ready (#1183). */
export interface UltTimer {
	readyIn?: number;
}

const roles = ["top", "jungle", "mid", "bot", "support"] as const;

/**
 * Each player's two spells at `second` of the game (#374). The snapshot is
 * the map at the start of the minute; a spell spent later in that minute goes
 * on cooldown at its event's second. Older logs carry no spells: none shown.
 */
export function spellTimers(
	snapshot: MapSnapshot,
	facts: MatchView["facts"],
	second: number,
): Map<string, readonly SpellTimer[]> {
	const timers = new Map<string, readonly SpellTimer[]>();
	snapshot.players.forEach((line, i) => {
		if (!line.spells) return;
		timers.set(
			line.player,
			line.spells.map(({ id, readyAt }) => {
				const back = readyAfterEvents(readyAt, i, id, facts, second);
				return back > second ? { id, readyIn: back - second } : { id };
			}),
		);
	});
	return timers;
}

/** Each player's ultimate at `second`, the same way as the spells (#1183). */
export function ultTimers(
	snapshot: MapSnapshot,
	facts: MatchView["facts"],
	second: number,
): Map<string, UltTimer> {
	const timers = new Map<string, UltTimer>();
	snapshot.players.forEach((line, i) => {
		if (line.ultReadyAt === undefined) return;
		const back = readyAfterEvents(line.ultReadyAt, i, "ult", facts, second);
		timers.set(line.player, back > second ? { readyIn: back - second } : {});
	});
	return timers;
}

/** The second a resource is ready, counting what its player spent up to `second`. */
function readyAfterEvents(
	readyAt: number,
	index: number,
	resource: string,
	facts: MatchView["facts"],
	second: number,
) {
	const side = index < roles.length ? "blue" : "red";
	const role = roles[index % roles.length];
	let back = readyAt;
	for (const fact of facts) {
		if (fact.type !== "match.event" || !fact.spent) continue;
		if ((fact.minute - 1) * 60 + fact.second > second) continue;
		for (const spent of fact.spent[side])
			if (spent.role === role && spent.resource === resource)
				back = Math.max(back, spent.readyAt);
	}
	return back;
}
