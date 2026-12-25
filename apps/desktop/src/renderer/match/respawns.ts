import type { MatchView, Role, Side } from "@rift-legends/contracts";

type Death = { died: number; back: number };

function recordDeaths(
	last: Map<string, Death>,
	fact: Extract<MatchView["facts"][number], { type: "match.event" }>,
	second: number,
) {
	const at = (fact.minute - 1) * 60 + fact.second;
	for (const kill of fact.kills) {
		if (kill.respawnAt === undefined) continue;
		const died = at + (kill.fightSecond ?? 0);
		const known = last.get(kill.victim);
		if (died <= second && (!known || died >= known.died))
			last.set(kill.victim, { died, back: kill.respawnAt });
	}
}

/** Each player's latest death up to `second` that still has them down. */
function currentDeaths(
	facts: MatchView["facts"],
	second: number,
): Map<string, Death> {
	const last = new Map<string, Death>();
	for (const fact of facts) {
		if (fact.type !== "match.event") continue;
		recordDeaths(last, fact, second);
	}
	for (const [player, { back }] of last)
		if (back <= second) last.delete(player);
	return last;
}

/**
 * Who is down at `second` of the game, with the seconds until each respawns
 * (#531). Each kill dies at its event's second plus its second in the fight
 * and comes back at `respawnAt`; a later death replaces an earlier one. Kills
 * from older logs carry no `respawnAt`: their victims stay unknown, not dead.
 */
export function respawnCountdowns(
	facts: MatchView["facts"],
	second: number,
): Map<string, number> {
	return new Map(
		[...currentDeaths(facts, second)].map(([player, { back }]) => [
			player,
			back - second,
		]),
	);
}

/** The roles of each side that are dead at some second. */
export type DeadRoles = Readonly<Record<Side, readonly Role[]>>;

export const NOBODY_DEAD: DeadRoles = { blue: [], red: [] };

/**
 * Who was dead at `second`, by side. The players a contest counts as `down`
 * are these and the ones still busy in another fight (#2023).
 */
export function deadRolesAt(
	facts: MatchView["facts"],
	second: number,
	players: ReadonlyMap<string, { side: Side; role: Role }>,
): DeadRoles {
	const dead: Record<Side, Role[]> = { blue: [], red: [] };
	for (const id of currentDeaths(facts, second).keys()) {
		const player = players.get(id);
		if (player) dead[player.side].push(player.role);
	}
	return dead;
}

/** The share of each dead player's whole death still to wait, for the clock sweep (#1496). */
export function respawnFractions(
	facts: MatchView["facts"],
	second: number,
): Map<string, number> {
	return new Map(
		[...currentDeaths(facts, second)].map(([player, { died, back }]) => [
			player,
			(back - second) / (back - died),
		]),
	);
}
