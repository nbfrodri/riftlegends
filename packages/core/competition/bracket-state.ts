import type { BestOf, Bracket, Slot } from "./bracket";

// Fills a bracket with teams from the results played so far (plan 12, B4, B6).

type MatchStatus = "waiting" | "ready" | "done" | "skipped";

interface ResolvedMatch {
	id: string;
	side: "upper" | "lower" | "final" | "reset";
	round: number;
	bestOf: BestOf;
	teamA: string | null;
	teamB: string | null;
	/** Better seed, who has the priority of game 1 (no rival choice). */
	priority: { team: string; seed: number; otherSeed: number } | null;
	status: MatchStatus;
	winner: string | null;
	loser: string | null;
}

export interface BracketState {
	matches: ResolvedMatch[];
	champion: string | null;
	/** Series lost by each team so far. */
	losses: Record<string, number>;
}

const loserOf = (
	winner: string | null,
	teamA: string | null,
	teamB: string | null,
) => {
	if (winner === null) return null;
	return winner === teamA ? teamB : teamA;
};

function statusOf(
	skipped: boolean,
	played: boolean,
	ready: boolean,
): MatchStatus {
	if (skipped) return "skipped";
	if (played) return "done";
	return ready ? "ready" : "waiting";
}

/** The better seed of the two; `teams` go from best to worst. */
function priorityOf(teams: readonly string[], a: string, b: string) {
	const seedA = teams.indexOf(a) + 1;
	const seedB = teams.indexOf(b) + 1;
	return seedA < seedB
		? { team: a, seed: seedA, otherSeed: seedB }
		: { team: b, seed: seedB, otherSeed: seedA };
}

/** `grand` is the grand final that a reset final waits for. */
function resolveMatch(
	{ id, side, round, bestOf }: Bracket["matches"][number],
	[teamA, teamB]: readonly [string | null, string | null],
	played: string | null,
	teams: readonly string[],
	grand: ResolvedMatch | undefined,
): ResolvedMatch {
	// The reset final is only played if the lower-bracket team won the final.
	const skipped = grand?.winner != null && grand.winner === teamA;
	const ready =
		teamA !== null &&
		teamB !== null &&
		!skipped &&
		(grand === undefined || grand.winner != null);
	if (played !== null && (!ready || (played !== teamA && played !== teamB))) {
		throw new RangeError(`Invalid result for match ${id}`);
	}
	return {
		id,
		side,
		round,
		bestOf,
		teamA,
		teamB,
		priority: ready ? priorityOf(teams, teamA, teamB) : null,
		status: statusOf(skipped, played !== null, ready),
		winner: played,
		loser: loserOf(played, teamA, teamB),
	};
}

/** The winner of the last match, or of the one before a skipped reset. */
function lastWinner(matches: readonly ResolvedMatch[]) {
	const last = matches[matches.length - 1] as ResolvedMatch;
	return last.status === "skipped"
		? (matches[matches.length - 2] as ResolvedMatch).winner
		: last.winner;
}

/**
 * `teams` go from best to worst seed. `results` maps a match id to its
 * winner. A result for a match that cannot be played yet, or for a team that
 * is not in it, is a bug of the caller and throws.
 */
export const resolveBracket = (
	bracket: Bracket,
	teams: readonly string[],
	results: Readonly<Record<string, string>>,
): BracketState => {
	if (teams.length !== bracket.size) {
		throw new RangeError(`Expected ${bracket.size} teams, got ${teams.length}`);
	}
	const byId = new Map<string, ResolvedMatch>();
	const teamOf = (slot: Slot): string | null => {
		if (slot.kind === "seed") return teams[slot.rank - 1] ?? null;
		const m = byId.get(slot.match);
		return (slot.kind === "winner" ? m?.winner : m?.loser) ?? null;
	};
	const losses: Record<string, number> = {};
	for (const m of bracket.matches) {
		const grand = m.side === "reset" ? byId.get("GF") : undefined;
		const match = resolveMatch(
			m,
			[teamOf(m.a), teamOf(m.b)],
			results[m.id] ?? null,
			teams,
			grand,
		);
		const { loser } = match;
		if (loser !== null) losses[loser] = (losses[loser] ?? 0) + 1;
		byId.set(m.id, match);
	}
	const matches = bracket.matches.map((m) => byId.get(m.id) as ResolvedMatch);
	if (bracket.upperChampion) {
		// No grand final: the upper winner is first once the lower final is played.
		const done = matches.at(-1)?.status === "done";
		return {
			matches,
			champion: done ? teamOf(bracket.upperChampion) : null,
			losses,
		};
	}
	return { matches, champion: lastWinner(matches), losses };
};
