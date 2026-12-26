import {
	type CareerHistory,
	type HistoryPlayer,
	type HistorySplit,
	type RealHonours,
	ROLES,
} from "@rift-legends/contracts";
import type { RunningSeason } from "../competition/handlers";
import { type splitMvp, yearAwards } from "./awards";
import type { Career } from "./career";
import { honourEvent } from "./finals";
import { championRoster, type Title } from "./history";
import {
	byRole,
	careerNames,
	coachesOf,
	fiveOf,
	type Names,
	openingSquad,
	squadOf,
} from "./history-people";
import {
	awardRows,
	clubsOf,
	endedSplits,
	type HistoryRows,
	inPlay,
	realTitle,
	toldTitle,
} from "./history-titles";
import { firstSeasonOf } from "./player-record";

// Everything about the splits of one year, of the career or real (plan 27, H1;
// #1722).

/** The series that decided a title, and who played each of its games. */
export interface FinalRecord {
	readonly series: string;
	readonly games: readonly (readonly {
		readonly player: string;
		readonly team: string;
	}[])[];
}

interface YearSource {
	readonly career: Career;
	readonly season: RunningSeason;
	readonly names: Names;
	readonly rows: HistoryRows;
	readonly finalOf: (title: Title) => FinalRecord | undefined;
}

const NOBODY = {
	final: null,
	lineup: [],
	others: [],
	substitutes: [],
	coach: null,
	finalMvp: null,
} as const;

/** The champion's squad and staff at the final, and who played in it. */
function champions(
	{ career, names, rows, finalOf }: YearSource,
	title: Title,
	squad: readonly HistoryPlayer[],
) {
	const { team, stage, day, position, mvp } = title;
	const record = title.score ? finalOf(title) : undefined;
	const played = (record?.games ?? []).flatMap((lines) =>
		lines
			.filter((line) => line.team === team)
			.map(({ player }, index) => ({ player, role: ROLES[index] ?? null })),
	);
	const known = new Map(squad.map((player) => [player.id, player]));
	const lineup = played.length
		? [...new Set(played.map(({ player }) => player))].map(
				(id): HistoryPlayer => ({
					games: null,
					best: null,
					...known.get(id),
					...names.person(id),
					role: played.find(({ player }) => player === id)?.role ?? null,
				}),
			)
		: fiveOf(squad);
	const inFinal = new Set(lineup.map(({ id }) => id));
	const moves = rows.moves.filter(
		({ from, to }) => from === team || to === team || (!from && !to),
	);
	const { substitutes } = championRoster(title, openingSquad(career, team), {
		moves,
		rosters: rows.rosters.filter(({ split }) => split === title.split),
	});
	return {
		final: record ? { series: record.series, stage, day } : null,
		lineup,
		others: squad.filter(({ id }) => !inFinal.has(id)),
		substitutes: substitutes.map(names.person),
		coach: coachesOf(career, names, team, moves)(position),
		finalMvp: mvp && { ...names.person(mvp.player), line: mvp },
	};
}

function mvpOf(
	{ player, ...figures }: NonNullable<ReturnType<typeof splitMvp>>,
	names: Names,
) {
	return { ...names.person(player), ...figures };
}

function toldSplits(source: YearSource, year: number): HistorySplit[] {
	const { season, names, rows } = source;
	return season.formats
		.flatMap(({ id: competition }) => {
			const event = honourEvent(season.graph, competition);
			if (!event) return [];
			return endedSplits(season, rows, { year, competition }).map(
				({ split, position, places, rosters, best, title }) => {
					const told = title && toldTitle(season, title);
					const squad = squadOf(
						rosters.filter(({ team }) => team === title?.team),
						names,
					);
					return {
						position,
						told: {
							...(told ?? {
								year,
								event,
								tournament: competition,
								competition,
								split: split || null,
								champion: null,
								runnerUp: null,
								score: null,
							}),
							...(title ? champions(source, title, squad) : NOBODY),
							mvp: best && mvpOf(best, names),
							places,
						},
					};
				},
			);
		})
		.sort((a, b) => a.position - b.position)
		.map(({ told }) => told);
}

/** The real splits of `year`: who won them of the people the career knows. */
function realSplits(
	{ competitions, players }: RealHonours,
	names: Names,
	year: number,
): HistorySplit[] {
	return competitions.flatMap((competition, index) => {
		if (competition.year !== year || !competition.champion) return [];
		const lineup = players
			.filter(({ titles }) => titles.includes(index))
			.map(({ player }) => ({
				...names.person(player),
				role: names.roleOf(player),
				games: null,
				best: null,
			}))
			.sort(byRole);
		const mvp = players.find(({ awards }) =>
			awards.some(([at, award]) => at === index && award === "finalsMvp"),
		);
		return [
			{
				...realTitle(competition),
				...NOBODY,
				lineup,
				mvp: null,
				finalMvp: mvp ? { ...names.person(mvp.player), line: null } : null,
				places: [],
			},
		];
	});
}

/** `career.history` of `year`; `null` for a year nothing is known of. */
export function careerHistory(
	career: Career,
	year: number,
	read: Pick<YearSource, "rows" | "finalOf">,
): CareerHistory | null {
	const { season } = career.season;
	if (!season || year > season.year) return null;
	const names = careerNames(career);
	if (year < firstSeasonOf(career)) {
		const splits = realSplits(
			career.content.honours ?? { competitions: [], players: [] },
			names,
			year,
		);
		return splits.length
			? { year, real: true, splits, allPro: [], inPlay: [] }
			: null;
	}
	const source = { career, season, names, ...read };
	const { leagues } = yearAwards(season.graph, awardRows(read.rows), year);
	return {
		year,
		real: false,
		splits: toldSplits(source, year),
		allPro: leagues.map(({ league, teams }) => ({
			league,
			teams: teams.map((team) =>
				team.map(({ player, ...line }) => {
					const rows = read.rows.rosters.filter(
						(row) => row.player === player && row.competition === league,
					);
					return {
						...names.person(player),
						...line,
						team: clubsOf(rows)[0] ?? "",
					};
				}),
			),
		})),
		inPlay: year === season.year ? inPlay(season) : [],
	};
}
