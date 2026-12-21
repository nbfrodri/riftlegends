import type {
	CareerRanking,
	CareerTeamRanking,
	QueryParams,
} from "@rift-legends/contracts";
import {
	openingRanking,
	type Projections,
	type SeasonSession,
} from "@rift-legends/core";
import type { OpenCareer } from "./career-views";

const RECENT = 5;
type Season = NonNullable<SeasonSession["season"]>;
type Row = CareerRanking["rows"][number];

function change(delta: number | null): Row["placeChange"] {
	if (delta === null) return { direction: "new", value: 0 };
	return {
		direction: delta > 0 ? "up" : delta < 0 ? "down" : "same",
		value: Math.abs(delta),
	};
}

function breakdown({
	team: _team,
	position: _position,
	change: delta,
	...series
}: Projections["rankingSeries"][number]) {
	return { ...series, change: change(delta) };
}

function initial(season: Season) {
	return openingRanking(
		[...season.graph.teams.values()],
		season.content.match.teams,
	).map(({ team, points, place }) => ({
		team,
		points,
		place,
		bestPlace: place,
		previousPlace: null,
		previousPoints: null,
	}));
}

/** The table and home card share the same world places, even with a region filter. */
export function careerRanking(
	{ session, store }: OpenCareer,
	{ region, limit }: QueryParams<"career.ranking">,
): CareerRanking | null {
	const career = session.state.career;
	const season = career?.season.season;
	if (!career || !store || !season) return null;
	const standings = store.rankingStandings();
	const year = standings[0]?.year ?? season.year;
	const week = standings[0]?.week ?? null;
	const managed = career.sacked ? null : career.team;
	const selected = (standings.length ? standings : initial(season))
		.flatMap((row) => {
			const entry = season.graph.teams.get(row.team);
			if (!entry || (region !== undefined && region !== entry.region))
				return [];
			return [{ ...row, region: entry.region }];
		})
		.filter(
			({ team }, index) =>
				limit === undefined || index < limit || team === managed,
		);
	const rows = selected.map((row): Row => {
		const { team, points, place, previousPlace, previousPoints, bestPlace } =
			row;
		const recent =
			week === null
				? []
				: store.rankingSeries(team, {
						year,
						week,
						limit: RECENT,
						includeWeek: true,
					});
		return {
			team,
			region: row.region,
			points,
			place,
			bestPlace,
			placeChange: change(
				previousPlace === null ? null : previousPlace - place,
			),
			pointsChange: change(
				previousPoints === null ? null : points - previousPoints,
			),
			form: recent
				.slice(0, RECENT)
				.map(({ score }) => (score[0] > score[1] ? "win" : "loss")),
			series: recent
				.filter((row) => row.year === year && row.week === week)
				.map(breakdown),
		};
	});
	return { year, week, rows };
}

export function teamRanking(
	{ session, store }: OpenCareer,
	team: string,
): CareerTeamRanking | null {
	const career = session.state.career;
	const season = career?.season.season;
	if (!career || !store || !season?.graph.teams.has(team)) return null;
	const weeks = store.rankingWeeks(team);
	const last = weeks.at(-1);
	const series = last
		? store.rankingSeries(team, {
				year: last.year,
				week: last.week,
				limit: RECENT,
			})
		: [];
	if (!series.length) {
		const start = initial(season).find((row) => row.team === team);
		if (!start) return null;
		// Every closed week places every team, so the first one dates the career.
		const year = weeks[0]?.year ?? season.year;
		return {
			team,
			weeks: [{ year, week: null, place: start.place, points: start.points }],
			series: [],
		};
	}
	return {
		team,
		weeks: weeks.map(({ year, week, place, points }) => ({
			year,
			week,
			place,
			points,
		})),
		series: series.map(breakdown),
	};
}
