import { type MatchEvent, ROLES } from "@rift-legends/contracts";
import type { MatchCause } from "./cause-keys";
import { killSecond } from "./player-state";
import type { MatchState } from "./state";

type Kill = MatchEvent["kills"][number];
type Death = { readonly diedAt: number; readonly respawnAt: number };

const TOLD: MatchCause = { key: "ace", points: 0 };

/**
 * Marks the aces of a minute: the kills that leave the five of a side dead at
 * their second (#540). It reads the whole minute in time order, because the
 * deaths can come from several events, and an event resolved later can hold an
 * earlier death. `before` is the state the minute starts from.
 */
export function markAces(
	before: MatchState,
	events: MatchEvent[],
): MatchEvent[] {
	const { slots } = before.context;
	const deaths = new Map<string, Death>();
	for (const side of ["blue", "red"] as const)
		for (const role of ROLES)
			deaths.set(
				before.context[side].players[role],
				before[side].players[role],
			);
	const isDown = (player: string, second: number) => {
		const death = deaths.get(player);
		return !!death && death.diedAt <= second && death.respawnAt > second;
	};
	const aces = new Set<Kill>();
	const kills = events
		.flatMap((event) =>
			event.kills.map((kill) => ({ kill, second: killSecond(event, kill) })),
		)
		.sort((a, b) => a.second - b.second);
	for (const { kill, second } of kills) {
		deaths.set(kill.victim, { diedAt: second, respawnAt: kill.respawnAt ?? 0 });
		const killer = slots.get(kill.killer)?.side;
		const side = slots.get(kill.victim)?.side;
		if (!killer || !side || killer === side) continue;
		const five = before.context[side].players;
		if (ROLES.every((role) => isDown(five[role], second))) aces.add(kill);
	}
	return events.map((event) =>
		event.kills.some((kill) => aces.has(kill))
			? {
					...event,
					kills: event.kills.map((kill) =>
						aces.has(kill) ? { ...kill, ace: true as const } : kill,
					),
					causes: [...event.causes, TOLD],
				}
			: event,
	);
}
