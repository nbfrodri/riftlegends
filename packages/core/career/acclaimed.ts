import type { SeasonSession } from "../competition/handlers";
import { max } from "../math/int";
import { popularity, recordOf, wonIn } from "../players/popularity";
import { popularityAt } from "../players/popularity-course";
import type { Emitted } from "../server/dispatcher";
import type { Career } from "./career";
import { type CareerRows, careerRecords } from "./player-record";
import { homesOf } from "./squad-popularity";

// Who became a star or a legend with the season that closes, for the news
// (plan 22, N1). His level counts, the one of each season (plan 16).

type Acclaim = "star" | "legend";

/**
 * `career.playersAcclaimed` for the players of the season that `career` closes
 * as `opened` opens: what their card says now and did not when it started.
 */
export function acclaimedPlayers(
	career: Career,
	opened: SeasonSession,
	rows: CareerRows,
): Emitted[] {
	const closed = career.season.season?.year;
	const known = careerRecords({ ...career, season: opened }, rows);
	if (closed === undefined || !known) return [];
	const players = homesOf(
		rows.rosters.filter(({ year }) => year === closed),
	).flatMap(({ id: player, team }) => {
		const record = known(player);
		const { won, record: now, season } = record;
		const before = recordOf(
			wonIn(won, (year) => year < closed),
			record.pastLevels.reduce((best, level) => max(best, level), 0),
		);
		const isStar = (year: number) =>
			popularityAt(record, year).level === "star";
		const level: Acclaim | null =
			popularity(now).level === "legend" &&
			popularity(before).level !== "legend"
				? "legend"
				: isStar(season) && !isStar(closed)
					? "star"
					: null;
		return level ? [{ player, team, level }] : [];
	});
	return players.length ? [{ type: "career.playersAcclaimed", players }] : [];
}
