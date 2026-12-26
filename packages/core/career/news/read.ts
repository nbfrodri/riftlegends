import {
	careerFacts,
	competitionFacts,
	financeFacts,
	marketFacts,
} from "@rift-legends/contracts";
import type { z } from "zod";
import { max } from "../../math/int";
import type { Fact } from "../../server/dispatcher";
import type { AwardRows } from "../awards";
import type { Career } from "../career";
import type { Projections } from "../projections";
import { type CareerWeek, mondayOf } from "../weeks";

// What the news of a week are told from (plan 22, N1): the facts from its first
// one to the next week's, and what the projections keep of them. The career is
// read by its positions, never whole.

const CATALOGS = [careerFacts, competitionFacts, financeFacts, marketFacts];

export type NewsFact = z.infer<(typeof CATALOGS)[number]["schema"]>;

type RankingWeek = Projections["rankingWeeks"][number];

/** What the store reads of one week. */
export interface NewsRows {
	readonly facts: readonly Fact[];
	/** The winner's side of each series. */
	readonly series: Projections["rankingSeries"];
	/** The first of the world that week, and the week before it with a table. */
	readonly leaders: readonly RankingWeek[];
}

/** The career's file, as the news read it. */
export interface NewsFile {
	/** Every week with facts, the oldest first. */
	newsWeeks(): readonly CareerWeek[];
	/** The rows of `week` up to the fact `end`, only facts of `types`. */
	newsRows(
		week: CareerWeek,
		end: number | undefined,
		types: readonly string[],
	): NewsRows;
	/** The user's clubs and every title. */
	trajectoryRows(): Pick<Projections, "trajectory" | "honours">;
	/** What the awards of the season `year` are worked out of. */
	awardRows(year: number): AwardRows;
}

type Dated<T> = T & { readonly day: number };

export interface NewsWeek
	extends Pick<NewsRows, "series" | "leaders">,
		CareerWeek {
	readonly career: Career;
	/** The formats and teams, the same all the career. */
	readonly graph: NonNullable<Career["season"]["season"]>["graph"];
	/** Its facts of `types`, in order, each with the day it happened. */
	facts<T extends NewsFact["type"]>(
		...types: T[]
	): Dated<Extract<NewsFact, { type: T }>>[];
	/** The titles won in it. */
	readonly honours: Projections["honours"];
	readonly awardRows: () => AwardRows;
	/** The user's club when the fact at `position` was saved, if they had one. */
	clubAt(position: number): string | null;
}

/** `fact` as this build writes it; one of other times that differs is no news. */
function known(fact: Fact): NewsFact | undefined {
	for (const { schema } of CATALOGS) {
		const parsed = schema.safeParse(fact);
		if (parsed.success) return parsed.data;
	}
	return undefined;
}

/** The facts with their day: their own, or that of the last series before. */
function dated(facts: readonly Fact[], first: number) {
	let last = first;
	return facts.flatMap((row) => {
		const fact = known(row);
		if (!fact) return [];
		const day = "day" in fact && fact.day !== undefined ? fact.day : last;
		last = max(last, day);
		return [{ ...fact, day }];
	});
}

export function readWeek(
	career: Career,
	file: NewsFile,
	week: CareerWeek,
	end: number | undefined,
	types: readonly string[],
): NewsWeek {
	const { season } = career.season;
	if (!season) throw new RangeError("No season has no news");
	const { facts, series, leaders } = file.newsRows(week, end, types);
	const { trajectory, honours } = file.trajectoryRows();
	const all = dated(facts, max(0, mondayOf(week.year, week.week)));
	return {
		...week,
		career,
		graph: season.graph,
		series,
		leaders,
		facts: <T extends NewsFact["type"]>(...wanted: T[]) =>
			all.filter((fact) =>
				wanted.some((type) => type === fact.type),
			) as unknown as Dated<Extract<NewsFact, { type: T }>>[],
		honours: honours.filter(
			({ position }) =>
				position >= week.position && (end === undefined || position < end),
		),
		awardRows: () => file.awardRows(week.year),
		clubAt: (position) => {
			const step = trajectory
				.filter(
					(row) =>
						(row.kind === "arrived" || row.kind === "sacked") &&
						row.position <= position,
				)
				.at(-1);
			return step?.kind === "arrived" ? step.team : null;
		},
	};
}
