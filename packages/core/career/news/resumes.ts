import type { CareerNews } from "@rift-legends/contracts";
import {
	isUnusedReservation,
	localFixtureId,
} from "../../competition/season-stages";
import { stageKey } from "../../competition/stage-model";
import { min } from "../../math/int";
import { byId } from "../awards";
import { mondayOf } from "../weeks";
import { knownFact, type NewsFile, type NewsWeek } from "./read";

// When play returns after a week without series, and in what (plan 22; #2234).

interface Played {
	readonly competition: string;
	readonly day: number;
}

/** Every series of the season in play, on the day it was or will be played. */
const planned = ({ career }: NewsWeek): Played[] => {
	const { season } = career.season;
	return (season?.calendar ?? []).flatMap(({ ref, series }) => {
		const stage = season?.stages.get(stageKey(ref));
		return series
			.filter(({ id }) => !isUnusedReservation(stage, localFixtureId(id)))
			.map(({ day }) => ({ competition: ref.competition, day }));
	});
};

/** The series of the first week with any after `week`, in its closed season. */
function played({ year, week }: NewsWeek, file: NewsFile): Played[] {
	const rows = file.newsWeeks();
	for (const [index, row] of rows.entries()) {
		if (row.year !== year || row.week <= week) continue;
		const { facts } = file.newsRows(row, rows[index + 1]?.position, [
			"competition.seriesRecorded",
		]);
		const series = facts.flatMap((row) => {
			const fact = knownFact(row);
			return fact?.type === "competition.seriesRecorded" ? [fact] : [];
		});
		if (series.length) return series;
	}
	return [];
}

/**
 * The next day of series after a week without any; of several competitions,
 * that of the user's league or else an international.
 */
export function resumesAfter(
	week: NewsWeek,
	file: NewsFile,
): CareerNews["resumes"] {
	if (week.facts("competition.seriesRecorded").length) return null;
	const { career, graph, year } = week;
	const from = mondayOf(year, week.week + 1);
	const isCurrent = career.season.season?.year === year;
	const later = (isCurrent ? planned(week) : played(week, file)).filter(
		({ day }) => day >= from,
	);
	const first = later.map(({ day }) => day).reduce(min, later[0]?.day ?? 0);
	const club = week.clubAt(week.position);
	const league = club && graph.teams.get(club)?.competition;
	const rank = (competition: string) =>
		competition === league ? 0 : graph.leagues.has(competition) ? 2 : 1;
	const [next] = later
		.filter(({ day }) => day === first)
		.map(({ competition }) => competition)
		.sort((a, b) => rank(a) - rank(b) || byId(a, b));
	return next === undefined ? null : { competition: next, day: first };
}
