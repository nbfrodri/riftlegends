import { type Fixed, fromInt } from "../math/fixed";
import { min, roundHalfEven } from "../math/int";
import { todayPopularity, wonIn } from "../players/popularity";
import { groupBy } from "./awards";
import type { Career } from "./career";
import { type CareerRows, careerRecords } from "./player-record";

// How well known the squad of each club is (plan 30, fans and prestige; #2017):
// one of the reasons its fans move in the preseason.

/** The most used players of a club that count. */
const SQUAD = 5;
/** The most points one player counts, so a legend is no club by himself. */
const MOST = fromInt(40);

const inOrder = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const byGames = <T extends { games: number; id: string }>(rows: T[]) =>
	rows.sort((a, b) => b.games - a.games || inOrder(a.id, b.id));

/** The players each club used the most, each only where he played most (A7). */
function mostUsed(rosters: CareerRows["rosters"]) {
	const homes = [...groupBy(rosters, ({ player }) => player)].flatMap(
		([player, own]) => {
			const clubs = [...groupBy(own, ({ team }) => team)].map(([id, rows]) => ({
				id,
				games: rows.reduce((sum, { games }) => sum + games, 0),
			}));
			const [home] = byGames(clubs);
			return home ? [{ id: player, team: home.id, games: home.games }] : [];
		},
	);
	return [...groupBy(homes, ({ team }) => team)].map(
		([team, players]) => [team, byGames(players).slice(0, SQUAD)] as const,
	);
}

/**
 * How well known the squad of each club is, on average, in the season that
 * closes: with the popularity each player had when it started, so what he won
 * in it does not count until the next one (A7).
 */
export function squadPopularity(
	career: Career,
	rows: CareerRows,
): ReadonlyMap<string, Fixed> {
	const recordOf = careerRecords(career, rows);
	if (!recordOf) return new Map();
	const known = (player: string) => {
		const { won, level, season } = recordOf(player);
		const before = wonIn(won, (year) => year < season);
		return min(MOST, todayPopularity(before, { season, level }).points);
	};
	const closing = career.season.season?.year;
	return new Map(
		mostUsed(rows.rosters.filter(({ year }) => year === closing)).map(
			([team, players]) => {
				const points = players.reduce((sum, { id }) => sum + known(id), 0);
				return [team, roundHalfEven(points, players.length) as Fixed];
			},
		),
	);
}
