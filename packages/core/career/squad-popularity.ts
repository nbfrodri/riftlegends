import { type Fixed, fromInt } from "../math/fixed";
import { min, roundHalfEven } from "../math/int";
import { popularityAt } from "../players/popularity-course";
import { byId, groupBy } from "./awards";
import type { Career } from "./career";
import { type CareerRows, careerRecords } from "./player-record";

// How well known the squad of each club is (plan 30, fans and prestige; #2017):
// one of the reasons its fans move in the preseason.

/** The most used players of a club that count. */
const SQUAD = 5;
/** The most points one player counts, so a legend is no club by himself. */
const MOST = fromInt(40);

const byGames = <T extends { games: number; id: string }>(rows: T[]) =>
	rows.sort((a, b) => b.games - a.games || byId(a.id, b.id));

/** The club each player played most for. */
export const homesOf = (rosters: CareerRows["rosters"]) =>
	[...groupBy(rosters, ({ player }) => player)].flatMap(([player, own]) => {
		const clubs = [...groupBy(own, ({ team }) => team)].map(([id, rows]) => ({
			id,
			games: rows.reduce((sum, { games }) => sum + games, 0),
		}));
		const [home] = byGames(clubs);
		return home ? [{ id: player, team: home.id, games: home.games }] : [];
	});

/** The players each club used the most, each only where he played most (A7). */
const mostUsed = (rosters: CareerRows["rosters"]) =>
	[...groupBy(homesOf(rosters), ({ team }) => team)].map(
		([team, players]) => [team, byGames(players).slice(0, SQUAD)] as const,
	);

/**
 * The most used players of each club in the season `year`, or only of `wanted`,
 * with the popularity each had when it started, so what he won in it does not
 * count until the next one (A7).
 */
export function knownSquads(
	career: Career,
	rows: CareerRows,
	year: number,
	wanted?: string,
) {
	const recordOf = careerRecords(career, rows);
	if (!recordOf) return new Map<string, never>();
	return new Map(
		mostUsed(rows.rosters.filter((row) => row.year === year))
			.filter(([team]) => wanted === undefined || team === wanted)
			.map(([team, players]) => [
				team,
				players.map(({ id }) => ({
					id,
					points: popularityAt(recordOf(id), year).points,
				})),
			]),
	);
}

/** How well known the squad of each club is, on average, as the season closes. */
export function squadPopularity(
	career: Career,
	rows: CareerRows,
): ReadonlyMap<string, Fixed> {
	const closing = career.season.season?.year;
	if (closing === undefined) return new Map();
	return new Map(
		[...knownSquads(career, rows, closing)].map(([team, players]) => {
			const sum = players.reduce(
				(all, { points }) => all + min(MOST, points),
				0,
			);
			return [team, roundHalfEven(sum, players.length) as Fixed];
		}),
	);
}
