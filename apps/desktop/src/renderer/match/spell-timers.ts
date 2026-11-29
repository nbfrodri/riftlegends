import type { MapSnapshot, MatchView, Spell } from "@rift-legends/contracts";

/** A summoner spell and the seconds until it is ready; undefined while ready. */
export interface SpellTimer {
	id: Spell;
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
		const side = i < roles.length ? "blue" : "red";
		const role = roles[i % roles.length];
		timers.set(
			line.player,
			line.spells.map(({ id, readyAt }) => {
				let back = readyAt;
				for (const fact of facts) {
					if (fact.type !== "match.event" || !fact.spent) continue;
					if ((fact.minute - 1) * 60 + fact.second > second) continue;
					for (const spent of fact.spent[side])
						if (spent.role === role && spent.resource === id)
							back = Math.max(back, spent.readyAt);
				}
				return back > second ? { id, readyIn: back - second } : { id };
			}),
		);
	});
	return timers;
}
