import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import type { Role } from "./attributes.ts";
import { compare } from "./queries.ts";

// Who starts for a club (#2143). The snapshot marks as a substitute whoever
// played half of its games of the season or fewer, so a position that several
// players shared has nobody marked as its starter.

type Game = RealSnapshot["games"][number];
type Candidate = { id: string; role: Role; sub: boolean };

const slot = (player: string, role: string | undefined) =>
	JSON.stringify([player, role]);

/** Games of each player by position in each tournament of `team`, the last first. */
function gamesByTournament(games: readonly Game[], team: string) {
	const tournaments = new Map<string, Map<string, number>>();
	for (const game of [...games].sort((a, b) => compare(b.date, a.date))) {
		if (!game.teams.some(({ id }) => id === team)) continue;
		const counts = tournaments.get(game.tournament) ?? new Map();
		tournaments.set(game.tournament, counts);
		for (const line of game.lines) {
			if (line.team !== team) continue;
			const key = slot(line.player, line.role);
			counts.set(key, (counts.get(key) ?? 0) + 1);
		}
	}
	return [...tournaments.values()];
}

/**
 * The order in which `team` fields the players of a position: its marked
 * starter, then whoever played more of its last tournament, and on a tie of
 * the one before.
 */
export function fieldingOrder(games: readonly Game[], team: string) {
	const tournaments = gamesByTournament(games, team);
	return (a: Candidate, b: Candidate) => {
		const marked = Number(a.sub) - Number(b.sub);
		if (marked) return marked;
		for (const played of tournaments) {
			const more =
				(played.get(slot(b.id, b.role)) ?? 0) -
				(played.get(slot(a.id, a.role)) ?? 0);
			if (more) return more;
		}
		return compare(a.id, b.id);
	};
}
