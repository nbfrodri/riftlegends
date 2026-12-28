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
 * `career.playersAcclaimed` as `career` opens a season, for the players of the
 * one before: what their card says now and did not when that one started.
 */
export function acclaimedPlayers(career: Career, rows: CareerRows): Emitted[] {
	const opened = career.season.season?.year;
	const known = careerRecords(career, rows);
	if (opened === undefined || !known) return [];
	const closed = opened - 1;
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
