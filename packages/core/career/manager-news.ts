import type { CareerManagerNews } from "@rift-legends/contracts";
import { max } from "../math/int";
import type { Career } from "./career";
import type { ManagerRow } from "./manager-history";

// What Inicio tells of the AI managers (plan 52, V3; #1762): the sackings and
// takeovers in the user's league or at a club they managed.

/** Before every day of a season. */
const OPENING = Number.MIN_SAFE_INTEGER;

type Moved = Exclude<ManagerRow, { kind: "season" }>;

/**
 * The season day the news starts at: the user's last series, so that it lasts
 * until the next one, or the opening of the season, which may be in November.
 * A sacked user plays none, and it starts at the sacking.
 */
function newsDay({ team, sacked, waitingSince, season }: Career) {
	const { records, year } = season.season ?? {};
	if (sacked) return (sacked.season === year ? waitingSince : null) ?? OPENING;
	let day = OPENING;
	for (const played of records?.values() ?? [])
		if (played.teams.includes(team)) day = max(day, played.day);
	return day;
}

/**
 * The news, one per club, the latest first. `former` are the clubs the user
 * has managed. A manager the user replaced is no news to them.
 */
export function managerNews(
	career: Career,
	rows: readonly ManagerRow[],
	former: readonly string[],
): CareerManagerNews {
	const { season } = career.season;
	if (!season) return [];
	const { teams } = season.graph;
	const league = teams.get(career.team)?.competition;
	const since = newsDay(career);
	const own = career.sacked ? null : career.team;
	const matters = ({ year, day, team, reason }: Moved) =>
		year === season.year &&
		day >= since &&
		reason !== "replaced" &&
		team !== own &&
		(former.includes(team) || teams.get(team)?.competition === league);
	const nameOf = (id: string) => {
		const nick = career.managers.find((manager) => manager.id === id)?.nick;
		return nick === undefined ? null : { id, nick };
	};
	const news = new Map<string, CareerManagerNews[number]>();
	for (const row of rows) {
		if (row.kind === "season" || !matters(row)) continue;
		const { team, manager, kind } = row;
		const known = news.get(team);
		// Deleted first, so that the club goes last in the map.
		news.delete(team);
		news.set(team, {
			team,
			former: former.includes(team),
			...(kind === "left"
				? { sacked: nameOf(manager), hired: null }
				: { sacked: known?.sacked ?? null, hired: nameOf(manager) }),
		});
	}
	return [...news.values()].reverse();
}
