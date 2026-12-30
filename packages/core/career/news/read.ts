import {
	careerFacts,
	competitionFacts,
	financeFacts,
	marketFacts,
} from "@rift-legends/contracts";
import type { z } from "zod";
import { max, min } from "../../math/int";
import type { Fact } from "../../server/dispatcher";
import type { AwardRows } from "../awards";
import type { Career } from "../career";
import type { Projections } from "../projections";
import { type CareerWeek, mondayOf, type WeekSpan } from "../weeks";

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
	/** The world ranking of that week, and the first of the one before. */
	readonly ranking: readonly RankingWeek[];
	readonly leaderBefore: string | null;
}

/** A series of a club, by its `competition.seriesRecorded`. */
export interface PastSeries {
	readonly year: number;
	readonly day: number;
	readonly fact: Fact;
}

/** A series of a season, its winner first. */
export type YearSeries = Pick<
	Projections["rankingSeries"][number],
	"position" | "team" | "opponent" | "competition" | "stage" | "score"
>;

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
	/** The last `count` games before `position`, each as its `match.ended`. */
	newsGames(position: number, count: number): readonly Fact[];
	/** The signings from the week `week` of `year` on, before `position`. */
	newsTransfers(year: number, week: number, position: number): readonly Fact[];
	/** The last series of `team` before `position`, or its last with `rival`. */
	newsLastSeries(
		team: string,
		position: number,
		rival?: string,
	): PastSeries | undefined;
	/** Every series of the season `year`, the oldest first. */
	newsSeries(year: number): readonly YearSeries[];
	/** The user's clubs and every title. */
	trajectoryRows(): Pick<Projections, "trajectory" | "honours">;
	/** Every split won, the last of each year too. */
	titles(): Projections["titles"];
	/** What the awards of the season `year` are worked out of. */
	awardRows(year: number): AwardRows;
}

type Dated<T> = T & { readonly day: number };

export interface NewsWeek
	extends Pick<NewsRows, "series" | "ranking" | "leaderBefore">,
		WeekSpan {
	readonly career: Career;
	/** The formats and teams, the same all the career. */
	readonly graph: NonNullable<Career["season"]["season"]>["graph"];
	/** Its facts of `types`, in order, each with the day it happened. */
	facts<T extends NewsFact["type"]>(
		...types: T[]
	): Dated<Extract<NewsFact, { type: T }>>[];
	/** Every title of the career, each at the fact that gave it. */
	readonly honours: Projections["honours"];
	/** Every split won, read only the weeks that end a stage. */
	readonly titles: () => Projections["titles"];
	readonly awardRows: () => AwardRows;
	/** Every series of its season, those after the week too. */
	readonly yearSeries: () => readonly YearSeries[];
	readonly gamesBefore: NewsFile["newsGames"];
	readonly transfersBefore: NewsFile["newsTransfers"];
	readonly lastSeries: NewsFile["newsLastSeries"];
	/** The user's club when the fact at `position` was saved, if they had one. */
	clubAt(position: number): string | null;
}

/** `fact` as this build writes it; one of other times that differs is no news. */
export function knownFact(fact: Fact): NewsFact | undefined {
	for (const { schema } of CATALOGS) {
		const parsed = schema.safeParse(fact);
		if (parsed.success) return parsed.data;
	}
	return undefined;
}

/** The day `week` starts for its facts: the opening one, as its season opens. */
function firstDay({ year, week }: CareerWeek, facts: readonly Fact[]) {
	if (week > 0) return max(0, mondayOf(year, week));
	const opened = facts.find(({ type }) => type === "career.dayReached")?.day;
	return typeof opened === "number" ? min(0, opened) : 0;
}

/** The facts with their day: their own, or the last one told before them. */
function dated(facts: readonly Fact[], first: number) {
	let last = first;
	return facts.flatMap((row) => {
		const fact = knownFact(row);
		if (!fact) return [];
		const day = "day" in fact && fact.day !== undefined ? fact.day : last;
		last = max(last, day);
		return [{ ...fact, day }];
	});
}

/** What the weeks of one answer read of the whole career, each only once. */
export interface SharedRows {
	readonly record: () => ReturnType<NewsFile["trajectoryRows"]>;
	readonly titles: () => Projections["titles"];
	readonly series: (year: number) => readonly YearSeries[];
}

export function sharedRows(file: NewsFile): SharedRows {
	let record: ReturnType<NewsFile["trajectoryRows"]> | undefined;
	let titles: Projections["titles"] | undefined;
	const series = new Map<number, readonly YearSeries[]>();
	return {
		record: () => (record ??= file.trajectoryRows()),
		titles: () => (titles ??= file.titles()),
		series: (year) => {
			const read = series.get(year) ?? file.newsSeries(year);
			series.set(year, read);
			return read;
		},
	};
}

export function readWeek(
	career: Career,
	file: NewsFile,
	{ end, ...week }: WeekSpan,
	types: readonly string[],
	shared: SharedRows = sharedRows(file),
): NewsWeek {
	const { season } = career.season;
	if (!season) throw new RangeError("No season has no news");
	const { facts, ...rows } = file.newsRows(week, end, types);
	const { trajectory, honours } = shared.record();
	const all = dated(facts, firstDay(week, facts));
	return {
		...{ ...week, end },
		career,
		graph: season.graph,
		...rows,
		facts: <T extends NewsFact["type"]>(...wanted: T[]) =>
			all.filter((fact) =>
				wanted.some((type) => type === fact.type),
			) as unknown as Dated<Extract<NewsFact, { type: T }>>[],
		honours,
		titles: shared.titles,
		awardRows: () => file.awardRows(week.year),
		yearSeries: () => shared.series(week.year),
		gamesBefore: file.newsGames,
		transfersBefore: file.newsTransfers,
		lastSeries: file.newsLastSeries,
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
