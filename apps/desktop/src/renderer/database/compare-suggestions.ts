import {
	type ContentDatabase,
	ROLE_AVERAGE_REFERENCES,
} from "@rift-legends/contracts";
import type { DatabasePlayer } from "./database-filters";

// Who to compare a player with before typing a name (#858): players of the
// same role, in three groups. Ties go by id, so the lists never depend on the
// order of the content. "Your player in that role" comes with the career's
// market and squad (plan 17).

const byId = (a: DatabasePlayer, b: DatabasePlayer) =>
	a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const byLevel = (a: DatabasePlayer, b: DatabasePlayer) =>
	b.level - a.level || byId(a, b);

export function compareSuggestions(
	player: DatabasePlayer,
	players: readonly DatabasePlayer[],
): {
	/** The 5 closest in level. */
	similar: DatabasePlayer[];
	/** Everyone in the other teams of the player's league, best first. */
	rivals: DatabasePlayer[];
	/** The 5 best in the world. */
	best: DatabasePlayer[];
} {
	const role = players.filter(
		(other) => other.role === player.role && other.id !== player.id,
	);
	const gap = (other: DatabasePlayer) => Math.abs(other.level - player.level);
	return {
		similar: [...role]
			.sort((a, b) => gap(a) - gap(b) || byId(a, b))
			.slice(0, 5),
		rivals: player.league
			? role
					.filter(
						(other) =>
							other.league === player.league && other.team !== player.team,
					)
					.sort(byLevel)
			: [],
		best: [...role].sort(byLevel).slice(0, 5),
	};
}

type RoleAverage = ContentDatabase["averages"][number];

/**
 * The averages of the player's role (#865): their league, their region, the
 * world and the top-league starters, in that order. The core computes them.
 * The region only shows when players of the role in it play in another
 * league (user's decision, 02-12); otherwise it repeats the league. Today the
 * content has top leagues only; second divisions will bring it.
 */
export function roleReferences(
	player: DatabasePlayer,
	averages: readonly RoleAverage[],
	players: readonly DatabasePlayer[],
): RoleAverage[] {
	const widerRegion = players.some(
		(other) =>
			other.role === player.role &&
			other.region === player.region &&
			other.league !== player.league,
	);
	const groupOf = {
		league: player.league,
		region: widerRegion ? player.region : undefined,
		world: undefined,
		starters: undefined,
	};
	return ROLE_AVERAGE_REFERENCES.flatMap((reference) =>
		averages.filter(
			(average) =>
				average.role === player.role &&
				average.reference === reference &&
				average.group === groupOf[reference],
		),
	);
}
