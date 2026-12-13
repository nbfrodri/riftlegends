import type { MapSnapshot, MatchView, Spell } from "@rift-legends/contracts";

/** A summoner spell and the seconds until it is ready; undefined while ready. */
export interface SpellTimer extends UltTimer {
	id: Spell;
}

/** A player's ultimate and the seconds until it is ready; empty while ready (#1183). */
export interface UltTimer {
	readyIn?: number;
	/** Remaining share of the cooldown, when its cast is recorded. */
	fraction?: number;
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
			line.spells.map(({ id, readyAt }) => ({
				id,
				...readyAfterEvents(readyAt, i, id, facts, second),
			})),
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
		timers.set(
			line.player,
			readyAfterEvents(line.ultReadyAt, i, "ult", facts, second),
		);
	});
	return timers;
}

/** Match the snapshot's deadline to its cast, including later uses during playback. */
function readyAfterEvents(
	readyAt: number,
	index: number,
	resource: string,
	facts: MatchView["facts"],
	second: number,
): UltTimer {
	const side = index < roles.length ? "blue" : "red";
	const role = roles[index % roles.length];
	let back = readyAt;
	let castAt: number | undefined;
	for (const fact of facts) {
		if (fact.type !== "match.event" || !fact.spent) continue;
		const at = (fact.minute - 1) * 60 + fact.second;
		if (at > second) continue;
		for (const spent of fact.spent[side]) {
			if (
				spent.role !== role ||
				spent.resource !== resource ||
				spent.readyAt < back
			)
				continue;
			back = spent.readyAt;
			castAt = at;
		}
	}
	if (back <= second) return {};
	const readyIn = back - second;
	return castAt === undefined
		? { readyIn }
		: { readyIn, fraction: readyIn / (back - castAt) };
}
