import {
	type SeasonTeam,
	type StageRef,
	stageKey,
} from "../competition/stage-model";
import { idiv } from "../math/int";
import type { Fact } from "../server/dispatcher";
import {
	initialRanking,
	preseasonRanking,
	type RankingSeries,
	rankingPlaces,
	rankSeries,
} from "./ranking";

type Play = RankingSeries["play"];
type Entry = readonly [string, number];

export interface RankingTeam {
	readonly id: string;
	readonly rating?: number | undefined;
}

export interface RankingSeason {
	year: number;
	teams: SeasonTeam[];
	competitions: {
		id: string;
		stages: { id: string; play: { type: Play } }[];
	}[];
}

export interface RankingContext {
	readonly year: number;
	readonly teams: readonly SeasonTeam[];
	readonly stages: readonly (readonly [string, Play])[];
	readonly points: readonly Entry[];
	readonly previous: readonly Entry[];
	readonly week: number | null;
}

interface Week {
	readonly year: number;
	readonly week: number;
	readonly team: string;
	readonly points: number;
	readonly place: number;
}

type Series = ReturnType<typeof rankSeries>["changes"][number] & {
	readonly year: number;
	readonly week: number;
	readonly position: number;
};

// Day zero is January 1. Count Mondays since then, with the opening
// (possibly partial) week numbered zero. 1 January 1 was a Monday.
export function weekOf(year: number, day: number) {
	const y = year - 1;
	const offset = (y + idiv(y, 4) - idiv(y, 100) + idiv(y, 400)) % 7;
	return idiv(day + offset, 7);
}

function startingPoints(
	teams: readonly SeasonTeam[],
	content: readonly RankingTeam[],
) {
	const ratings = new Map(content.map((team) => [team.id, team.rating]));
	return initialRanking(
		teams.map((team) => {
			const rating = ratings.get(team.id);
			return rating === undefined ? team : { ...team, rating };
		}),
	);
}

/** Before the first Monday, use the same starting points as the projection. */
export function openingRanking(
	teams: readonly SeasonTeam[],
	content: readonly RankingTeam[],
) {
	return rankingPlaces(teams, startingPoints(teams, content));
}

/** One command or rebuild. Only unfinished stages can still record series. */
export class RankingProjection {
	readonly series: Series[] = [];
	readonly weeks: Week[] = [];
	private year: number | null;
	private teams: readonly SeasonTeam[];
	private stages: Map<string, Play>;
	private points: Map<string, number>;
	private previous: Map<string, number>;
	private week: number | null;

	constructor(context?: RankingContext) {
		this.year = context?.year ?? null;
		this.teams = context?.teams ?? [];
		this.stages = new Map(context?.stages);
		this.points = new Map(context?.points);
		this.previous = new Map(context?.previous);
		this.week = context?.week ?? null;
	}

	context(): RankingContext | undefined {
		if (this.year === null) return undefined;
		return {
			year: this.year,
			teams: this.teams,
			stages: [...this.stages],
			points: [...this.points],
			previous: [...this.previous],
			week: this.week,
		};
	}

	start(
		{ year, teams, competitions }: RankingSeason,
		content: readonly RankingTeam[],
	) {
		if (!teams?.length) return;
		this.close();
		if (this.year === null) {
			this.points = startingPoints(teams, content);
		} else if (year > this.year) {
			for (const row of preseasonRanking(teams, this.points))
				this.points.set(row.team, row.points);
		}
		this.year = year;
		this.teams = teams;
		this.stages.clear();
		for (const { id: competition, stages } of competitions)
			for (const { id: stage, play } of stages)
				this.stages.set(stageKey({ competition, stage }), play.type);
	}

	apply(fact: Fact) {
		if (this.year === null) return;
		if (fact.type === "competition.stageFinished") {
			this.stages.delete(stageKey(fact as unknown as StageRef));
			if (!this.stages.size) this.close();
			return;
		}
		if (
			fact.type !== "competition.seriesRecorded" &&
			fact.type !== "competition.seriesPending"
		)
			return;
		const played = fact as unknown as RankingSeries;
		const play = this.stages.get(stageKey(played));
		if (!play) return;
		const week = weekOf(this.year, played.day);
		if (week !== this.week) this.close();
		if (fact.type === "competition.seriesPending") return;
		const { points, changes } = rankSeries(this.points, [{ ...played, play }]);
		this.points = points;
		this.week = week;
		for (const row of changes)
			this.series.push({
				year: this.year,
				week,
				position: fact.position,
				...row,
			});
	}

	/**
	 * The career has reached `day` of the season, the one its overview shows:
	 * a week before it is over, with no need to wait for the next series (P2).
	 */
	reach(day: number) {
		const { year, week } = this;
		if (year !== null && week !== null && weekOf(year, day) > week)
			this.close();
	}

	private close() {
		const { year, week } = this;
		if (year === null || week === null) return;
		for (const { team, points, place } of rankingPlaces(
			this.teams,
			this.points,
			this.previous,
		)) {
			this.weeks.push({ year, week, team, points, place });
			this.previous.set(team, place);
		}
		this.week = null;
	}
}
