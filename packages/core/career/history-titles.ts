import type {
	CareerTitles,
	HistoryInPlay,
	HistoryTitle,
	HonourCompetition,
} from "@rift-legends/contracts";
import type { RunningSeason } from "../competition/handlers";
import { type Stage, splitsOf, stageKey } from "../competition/stage-model";
import { pastTitlesOf } from "../content/past-titles";
import { min } from "../math/int";
import { type AwardRows, byId, groupBy, splitMvp, teamGames } from "./awards";
import type { Career } from "./career";
import { honourEvent } from "./finals";
import type { Honour, Move, Placing, SplitRoster, Title } from "./history";
import { finalPlacings } from "./placings";
import { firstSeasonOf } from "./player-record";
import { tournamentOf } from "./tournament";

// Every split won, in the career and in the real years before it (plan 27,
// §3.5; #1722), and what the queries of its history share.

/** What the career's file keeps of what is asked about: a year, a club, a player. */
export interface HistoryRows {
	readonly titles: readonly Title[];
	readonly honours: readonly Honour[];
	readonly placings: readonly Placing[];
	readonly rosters: readonly SplitRoster[];
	readonly moves: readonly Move[];
}

/** A season has its splits as groups of the stages of each competition. */
const splitStages = ({ formats }: RunningSeason, competition: string) =>
	splitsOf(
		formats.find(({ id }) => id === competition) ?? {
			stages: [] as Stage[],
		},
	).map(([split = "", stages]) => ({
		split,
		stages: stages.map(({ id }) => id),
	}));

export const clubOf = (team: string) => ({ team, club: team });

/** `title`, of an event that counts, as the screens read it. */
export function toldTitle(
	{ graph }: Pick<RunningSeason, "graph">,
	title: Title,
): HistoryTitle | undefined {
	const { year, competition, split, team, runnerUp, score } = title;
	const event = honourEvent(graph, competition);
	return (
		event && {
			year,
			event,
			tournament: competition,
			competition,
			split: split || null,
			champion: clubOf(team),
			runnerUp: runnerUp === null ? null : clubOf(runnerUp),
			score,
		}
	);
}

const finalistOf = (finalist: HonourCompetition["champion"]) =>
	finalist ? { team: finalist.name, club: finalist.id } : null;

/** Every real title before the career's first season, oldest first. */
export function titlesBefore(career: Pick<Career, "set" | "content">) {
	const first = firstSeasonOf(career);
	return pastTitlesOf(career.set).filter(({ year }) => year < first);
}

export const realTitle = (competition: HonourCompetition): HistoryTitle => ({
	year: competition.year,
	event: competition.event,
	tournament: tournamentOf(competition),
	competition: competition.name,
	split: null,
	champion: finalistOf(competition.champion),
	runnerUp: finalistOf(competition.runnerUp),
	score: null,
});

export function inPlay(season: RunningSeason): HistoryInPlay[] {
	const { formats, graph, stages, calendar } = season;
	return formats.flatMap(({ id }) => {
		const event = honourEvent(graph, id);
		const left = splitStages(season, id).filter(({ stages: own }) => {
			const stage = own.at(-1);
			return (
				stage !== undefined &&
				!stages.get(stageKey({ competition: id, stage }))?.done
			);
		});
		if (!event || !left.length) return [];
		const days = calendar
			.filter(({ ref }) => ref.competition === id)
			.map(({ startDay }) => startDay);
		return [
			{
				event,
				tournament: id,
				startDay: days.reduce(min, days[0] ?? 0),
				splits: left.flatMap(({ split }) => split || []),
			},
		];
	});
}

/** `career.titles`; `null` before the first season. */
export function careerTitles(
	career: Career,
	titles: readonly Title[],
): CareerTitles | null {
	const { season } = career.season;
	if (!season) return null;
	return {
		firstSeason: firstSeasonOf(career),
		season: season.year,
		titles: [
			...titlesBefore(career).map(realTitle),
			...titles.flatMap((row) => toldTitle(season, row) ?? []),
		],
		inPlay: inPlay(season),
	};
}

/** What the awards read, all of it told by who played each split. */
export const awardRows = ({
	honours,
	placings,
	rosters,
}: Pick<HistoryRows, "honours" | "placings" | "rosters">): AwardRows => ({
	honours,
	placings,
	rosters,
	players: rosters,
	teams: [
		...new Map(
			rosters.map((row) => [`${row.year} ${row.competition}`, row]),
		).values(),
	].flatMap(({ year, competition }) =>
		[
			...teamGames(
				rosters.filter(
					(row) => row.year === year && row.competition === competition,
				),
			),
		].map(([team, games]) => ({ year, competition, team, games })),
	),
});

/** The splits of `competition` that ended in the year, each with its rows. */
export function endedSplits(
	season: RunningSeason,
	rows: Pick<HistoryRows, "titles" | "placings" | "rosters">,
	{ year, competition }: { year: number; competition: string },
) {
	const own = <T extends { year: number; competition: string }>(
		all: readonly T[],
	) => all.filter((r) => r.year === year && r.competition === competition);
	const placings = own(rows.placings);
	return splitStages(season, competition).flatMap(({ split, stages }) => {
		const end = placings.find(({ stage }) => stage === stages.at(-1));
		if (!end) return [];
		const places = finalPlacings(
			season.graph,
			placings.filter(({ stage }) => stages.includes(stage)),
			year,
			competition,
		);
		const rosters = own(rows.rosters).filter((r) => r.split === split);
		const best = splitMvp(
			rosters,
			new Map(places.map(({ team, from, to }) => [team, { from, to }])),
		);
		const title = own(rows.titles).find((r) => r.split === split);
		return [{ split, position: end.position, places, rosters, best, title }];
	});
}

/** The clubs of `rosters`, the one with the most games first. */
export const clubsOf = (rosters: readonly SplitRoster[]) =>
	[...groupBy(rosters, ({ team }) => team)]
		.map(([team, rows]) => ({
			team,
			games: rows.reduce((sum, { games }) => sum + games, 0),
		}))
		.sort((a, b) => b.games - a.games || byId(a.team, b.team))
		.map(({ team }) => team);
