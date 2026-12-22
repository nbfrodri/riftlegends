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
				...readyAfterEvents(snapshot.minute, readyAt, i, id, facts, second),
			})),
		);
	});
	return timers;
}

/**
 * Each player's ultimate at `second`, the same way as the spells (#1183). A
 * hextech dragon of the minute shortens the ones of its side from its second,
 * to what the `next` snapshot says (#911).
 */
export function ultTimers(
	snapshot: MapSnapshot,
	facts: MatchView["facts"],
	second: number,
	next?: MapSnapshot,
): Map<string, UltTimer> {
	const timers = new Map<string, UltTimer>();
	snapshot.players.forEach((line, i) => {
		if (line.ultReadyAt === undefined) return;
		timers.set(
			line.player,
			readyAfterEvents(
				snapshot.minute,
				line.ultReadyAt,
				i,
				"ult",
				facts,
				second,
				next?.players[i]?.ultReadyAt,
			),
		);
	});
	return timers;
}

/**
 * Match the snapshot's deadline to its cast, including later uses during
 * playback. A cast the snapshot already counts gives only its second: a
 * hextech dragon after it brings the deadline forward (#911).
 */
function readyAfterEvents(
	/** The snapshot's minute: it has every event up to it. */
	minute: number,
	readyAt: number,
	index: number,
	resource: string,
	facts: MatchView["facts"],
	second: number,
	/** The deadline the next snapshot has: a hextech dragon may have cut it. */
	nextReadyAt?: number,
): UltTimer {
	const side = index < roles.length ? "blue" : "red";
	const role = roles[index % roles.length];
	const told = facts.flatMap((fact) =>
		fact.type === "match.event"
			? [{ ...fact, at: (fact.minute - 1) * 60 + fact.second }]
			: [],
	);
	const cast = told
		.flatMap(({ spent, minute, at }) =>
			(spent?.[side] ?? [])
				.filter((s) => s.role === role && s.resource === resource)
				.map((s) => ({ minute, at, readyAt: s.readyAt })),
		)
		.filter(({ at }) => at <= second)
		.at(-1);
	const full = cast && cast.minute > minute ? cast.readyAt : readyAt;
	const hastened = told.some(
		(e) =>
			e.drake === "hextech" &&
			e.side === side &&
			e.minute > minute &&
			e.at <= second &&
			e.at >= (cast?.at ?? 0),
	);
	// A later cast in the minute has a later deadline: the next one is not his.
	const back = hastened ? Math.min(full, nextReadyAt ?? full) : full;
	if (back <= second) return {};
	const readyIn = back - second;
	return cast && cast.readyAt >= back
		? { readyIn, fraction: readyIn / (back - cast.at) }
		: { readyIn };
}
