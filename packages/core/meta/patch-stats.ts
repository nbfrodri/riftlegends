import { ROLES, type Role } from "@rift-legends/contracts";
import { SCALE } from "../math/fixed";
import { roundHalfEven } from "../math/int";
import type { Emitted } from "../server/dispatcher";
import { type ByRole, byRole } from "./power";

// What the games of a patch say of each champion (plan 18, §4, step 1). It
// comes from the facts of the series of every league, a few at a time.

interface Picks {
	readonly picks: number;
	readonly wins: number;
}

export interface PatchStats {
	/** Games finished since the last patch. */
	readonly games: number;
	readonly picks: ByRole<Picks>;
	readonly bans: ReadonlyMap<string, number>;
	/**
	 * The bans of the game being drafted. They count when it ends, as the game
	 * does: otherwise a champion could be in more games than were played.
	 */
	readonly drafting: readonly string[];
}

export const NO_GAMES: PatchStats = {
	games: 0,
	picks: byRole(() => new Map()),
	bans: new Map(),
	drafting: [],
};

/** What `match.ended` gives here: blue's five in role order, then red's. */
interface EndedGame {
	readonly winner: string;
	readonly players: readonly {
		readonly team: string;
		readonly champion: string;
	}[];
}

/** `stats` plus the games that end among `facts`, with their bans. */
export function countGames(
	stats: PatchStats,
	facts: readonly Emitted[],
): PatchStats {
	let { games, drafting } = stats;
	const bans = new Map(stats.bans);
	const picks = byRole((role) => new Map(stats.picks[role]));
	for (const fact of facts) {
		if (fact.type === "draft.banned" && fact.champion !== null) {
			drafting = [...drafting, fact.champion as string];
		}
		if (fact.type !== "match.ended") continue;
		games++;
		for (const champion of drafting)
			bans.set(champion, (bans.get(champion) ?? 0) + 1);
		drafting = [];
		const { winner, players } = fact as unknown as EndedGame;
		for (const [i, { team, champion }] of players.entries()) {
			const inRole = picks[ROLES[i % ROLES.length] as Role];
			const before = inRole.get(champion) ?? { picks: 0, wins: 0 };
			inRole.set(champion, {
				picks: before.picks + 1,
				wins: before.wins + Number(team === winner),
			});
		}
	}
	return { games, picks, bans, drafting };
}

/** What the games of a patch say of a champion in a role. */
interface RolePresence extends Picks {
	/** Games it was picked for the role in, plus its share of the bans. */
	readonly contested: number;
	/** `contested` over the games, × 10,000. */
	readonly presence: number;
}

const picksIn = (stats: PatchStats, champion: string, role: Role): Picks =>
	stats.picks[role].get(champion) ?? { picks: 0, wins: 0 };

const totalPicks = (stats: PatchStats, champion: string) =>
	ROLES.reduce((sum, role) => sum + picksIn(stats, champion, role).picks, 0);

const shareOfGames = (contested: number, times: number, games: number) =>
	games === 0 ? 0 : roundHalfEven(contested * SCALE, times * games);

/**
 * The presence of a champion in a role: its bans go to its roles as its picks
 * do, like the pipeline's (#401), and whole to each one if nobody picks it.
 */
export function presenceIn(
	stats: PatchStats,
	champion: string,
	role: Role,
): RolePresence {
	const own = picksIn(stats, champion, role);
	const total = totalPicks(stats, champion);
	const bans = stats.bans.get(champion) ?? 0;
	const [part, whole] =
		total === 0 ? [bans, 1] : [own.picks * (total + bans), total];
	return {
		...own,
		contested: roundHalfEven(part, whole),
		presence: shareOfGames(part, whole, stats.games),
	};
}

/** The presence of a champion in any role, × 10,000. */
export const presenceOf = (stats: PatchStats, champion: string): number =>
	shareOfGames(
		totalPicks(stats, champion) + (stats.bans.get(champion) ?? 0),
		1,
		stats.games,
	);
