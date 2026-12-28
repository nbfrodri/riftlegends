import type { Career } from "../career";

// The club a player was in on any day of the career, from his moves (plan 22,
// #2081): the news of an old week never look at where he is today.

export interface When {
	readonly year: number;
	readonly day: number;
}

export const isBefore = (a: When, b: When) =>
	a.year < b.year || (a.year === b.year && a.day < b.day);

/** The stay of a player in a club. */
export interface Stay {
	readonly club: string;
	/** When he signed; `null` since before the career. */
	readonly since: When | null;
	/** The last club he was in before, if any, and when he left it. */
	readonly from: string | null;
	readonly left: When | null;
}

/** Where `player`, who started the career at `home`, was on `day`. */
export function stayOn(
	{ clubMoves }: Pick<Career, "clubMoves">,
	player: string,
	home: string | null,
	day: When,
): Stay | null {
	const moves = (clubMoves.get(player) ?? []).filter(
		(move) => !isBefore(day, move),
	);
	const last = moves.at(-1);
	if (!last)
		return home === null
			? null
			: { club: home, since: null, from: null, left: null };
	if (last.to === null) return null;
	// The move after a stay is the one that ended it.
	const before = [home, ...moves.map(({ to }) => to)]
		.map((club, at) => ({ club, left: moves[at] ?? null }))
		.filter(({ club, left }) => club !== null && left !== null)
		.at(-1);
	return {
		...{ club: last.to, since: last },
		...{ from: before?.club ?? null, left: before?.left ?? null },
	};
}
