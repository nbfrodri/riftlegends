import type {
	CareerHeadToHead,
	CareerPlayerRecords,
	CareerTrajectory,
} from "@rift-legends/contracts";
import { type CareerState, type Session, trajectory } from "@rift-legends/core";
import type { CareerStore } from "@rift-legends/persistence";

// The career queries the host answers from the projections a career's file
// keeps (plan 13, #731), which the core never sees.

/** A career session: its state and, once it has a career, its file. */
interface OpenCareer {
	readonly session: Session<CareerState>;
	readonly store?: CareerStore | undefined;
}

/**
 * `career.headToHead` (plan 14, S1): the season's series and games of the
 * user's team against `opponent`, from the projection the file keeps (#731).
 */
export function headToHead(
	{ session, store }: OpenCareer,
	opponent: string,
): CareerHeadToHead | null {
	const career = session.state.career;
	const year = career?.season.season?.year;
	if (!career || !store || year === undefined) return null;
	const { team } = career;
	const row = store.headToHead(year, team, opponent);
	if (!row) return { year, series: [0, 0], games: [0, 0] };
	const mine = row.teams.indexOf(team);
	const theirs = 1 - mine;
	return {
		year,
		series: [row.series[mine] ?? 0, row.series[theirs] ?? 0],
		games: [row.games[mine] ?? 0, row.games[theirs] ?? 0],
	};
}

/**
 * `career.playerRecords` (#764): wins and losses of each of `players` with
 * each champion, over every season, from the player projection (#731).
 */
export function playerRecords(
	{ session, store }: OpenCareer,
	players: readonly string[],
): CareerPlayerRecords | null {
	if (!session.state.career || !store) return null;
	const rows = new Map<string, CareerPlayerRecords[number]>();
	for (const { player, champion, games, wins } of store.playerStats(players)) {
		const key = `${player}\u0000${champion}`;
		const row = rows.get(key) ?? { player, champion, won: 0, lost: 0 };
		rows.set(key, {
			...row,
			won: row.won + wins,
			lost: row.lost + games - wins,
		});
	}
	return [...rows.values()];
}

/** `career.trajectory` (plan 14 §6, Y1): from the trajectory projection. */
export function careerTrajectory({
	session,
	store,
}: OpenCareer): CareerTrajectory | null {
	if (!session.state.career || !store) return null;
	return trajectory(store.trajectoryRows());
}
