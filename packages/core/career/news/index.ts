import {
	type CareerNews,
	type CareerNewsSeason,
	NEWS_MAX,
	type NewsClass,
	type NewsItem,
	type NewsWeekRef,
} from "@rift-legends/contracts";
import { byId } from "../awards";
import type { Career } from "../career";
import { dayReached } from "../day-reached";
import { everyWeek, mondayOf, type WeekSpan, weekOf } from "../weeks";
import { balance } from "./balance";
import { awards, titles, upsets } from "./competitions";
import { decisions } from "./decisions";
import { events, qualified } from "./events";
import { fivesOf } from "./fives";
import { playoffs, regular } from "./leagues";
import { acclaimed, inDanger, managers, transfers } from "./people";
import { reunion, youngster } from "./players";
import {
	type NewsFile,
	type NewsWeek,
	readWeek,
	type SharedRows,
	sharedRows,
} from "./read";
import { resumesAfter } from "./resumes";
import { extraPlaces, fans, numberOne } from "./standings";
import { itemOf, type NewsSource } from "./story";
import { streaks } from "./streaks";
import { teamOfTheWeek } from "./team-of-week";

// The news of a week (plan 22; #2043): each class has a source that tells
// stories of the week's facts, and the best ones are chosen here. Nothing is
// saved: the same facts give the same news (C1).

const SOURCES: Readonly<Record<NewsClass, NewsSource>> = {
	title: titles,
	awards,
	event: events,
	qualified,
	regular,
	playoffs,
	streak: streaks,
	weekly: teamOfTheWeek,
	balance,
	reunion,
	youngster,
	transfer: transfers,
	manager: managers,
	upset: upsets,
	ranking: numberOne,
	fans,
	popularity: acclaimed,
	places: extraPlaces,
	danger: inDanger,
	decision: decisions,
};

/** The most of a class in a week, but for titles and the user's own (N2). */
const MAX_OF_CLASS = 3;
const CLOSENESS = ["own", "league", "world"];

/** The facts any class reads, and those that tell the day of the others. */
const FACTS = [
	...new Set([
		"competition.seriesRecorded",
		"career.dayReached",
		...Object.values(SOURCES).flatMap(({ facts }) => facts),
	]),
];

/**
 * What leaves its place to whatever else happened: a streak, and before it the
 * team of the week, which any week with games has.
 */
const FILLERS: readonly NewsClass[] = ["streak", "weekly"];
const fillerRank = (item: NewsItem) => FILLERS.indexOf(item.class);

/** The most important first, then the closest and the latest. */
const inOrder = (a: NewsItem, b: NewsItem) =>
	b.importance - a.importance ||
	fillerRank(a) - fillerRank(b) ||
	CLOSENESS.indexOf(a.closeness) - CLOSENESS.indexOf(b.closeness) ||
	b.day - a.day ||
	byId(a.id, b.id);

/** A reunion tells less of its series than whatever else happened in it. */
const isAside = (item: NewsItem) => Number(item.class === "reunion");

/** The best item of each event, in order, and how to draw each one. */
function storiesOf(week: NewsWeek) {
	const events = new Set<string>();
	const told = Object.values(SOURCES)
		.flatMap(({ tell }) => tell(week))
		.map((story) => ({ story, item: itemOf(week, story) }))
		.sort(
			(a, b) => isAside(a.item) - isAside(b.item) || inOrder(a.item, b.item),
		)
		.filter(({ story: { event } }) => {
			const isNew = !events.has(event);
			events.add(event);
			return isNew;
		})
		.sort((a, b) => inOrder(a.item, b.item));
	return {
		items: told.map(({ item }) => item),
		figures: new Map(told.map(({ story, item }) => [item.id, story.figure])),
	};
}

/** Of two as important, the user's league goes before the rest of the world. */
const leagueFirst = (a: NewsItem, b: NewsItem) =>
	b.importance - a.importance ||
	Number(a.closeness === "world") - Number(b.closeness === "world");

/**
 * The user's own, the best new star, whose place no legend takes, and the best
 * of the rest while there is room, first of the user's league (N2).
 */
export function chosenOf(items: readonly NewsItem[]) {
	const chosen = items
		.filter(({ closeness }) => closeness === "own")
		.slice(0, NEWS_MAX);
	const told = new Map<NewsClass, number>();
	const star = items.find(
		({ template, closeness }) => template === "star" && closeness !== "own",
	);
	const rest = [...items].sort(leagueFirst);
	for (const item of star ? [star, ...rest] : rest) {
		if (chosen.length === NEWS_MAX) break;
		const count = told.get(item.class) ?? 0;
		if (chosen.includes(item) || item.closeness === "own") continue;
		if (count === MAX_OF_CLASS && item.class !== "title") continue;
		told.set(item.class, count + 1);
		chosen.push(item);
	}
	return chosen.sort(inOrder);
}

/** The people the user's club negotiates with now. */
const negotiatedWith = ({ team, sacked, market }: Career) =>
	new Set<string>(
		market.negotiations
			.filter(({ from, to, status }) =>
				Boolean(!sacked && status !== "over" && (from === team || to === team)),
			)
			.map((offer) => ("staff" in offer ? offer.staff : offer.player)),
	);

/** What Home has an alert of its own for. */
const TOLD_APART: ReadonlySet<NewsClass> = new Set([
	"fans",
	"manager",
	"places",
]);

/** The one item Home tells, if any is about the user (D3). */
export function noticeOf(career: Career, items: readonly NewsItem[]) {
	const people = negotiatedWith(career);
	const own = items.find(
		(item) =>
			!TOLD_APART.has(item.class) &&
			(item.closeness === "own" ||
				item.people.some(({ id }) => people.has(id))),
	);
	return own?.id ?? null;
}

/** Every week that is over, as its Sunday or its season is. */
function closedWeeks(career: Career, file: NewsFile): readonly WeekSpan[] {
	const reached = dayReached({ career });
	const year = career.season.season?.year;
	const current =
		year === undefined || reached === undefined
			? undefined
			: weekOf(year, reached);
	return everyWeek(file.newsWeeks(), current).filter(
		({ end, week }) =>
			end !== undefined || current === undefined || week < current,
	);
}

/** The items a week keeps, without what only its own page draws. */
function toldIn(
	career: Career,
	file: NewsFile,
	row: WeekSpan,
	shared?: SharedRows,
) {
	const week = readWeek(career, file, row, FACTS, shared);
	const { items, figures } = storiesOf(week);
	return { items: chosenOf(items), figures, week };
}

/** The news of the week `at`, or of the last one; `null` if it is not over. */
export function careerNews(
	career: Career,
	file: NewsFile,
	at?: NewsWeekRef,
): CareerNews | null {
	const closed = closedWeeks(career, file);
	const row = at
		? closed.find(({ year, week }) => year === at.year && week === at.week)
		: closed.at(-1);
	if (!row) return null;
	const { year, week } = row;
	const told = toldIn(career, file, row);
	const items = told.items.map((item) => ({
		...item,
		figure: told.figures.get(item.id)?.() ?? null,
		fives: fivesOf(told.week, item),
	}));
	return {
		year,
		week,
		monday: mondayOf(year, week),
		items,
		resumes: resumesAfter(told.week, file),
		notice: row === closed.at(-1) ? noticeOf(career, items) : null,
		weeks: closed.map((past) => ({ year: past.year, week: past.week })),
	};
}

/**
 * What each week of a file told, by its first fact. A week with facts of
 * another one after it never changes, so its part of the line is worked out
 * only once.
 */
const weights = new WeakMap<NewsFile, Map<number, number>>();

function weightOf(
	career: Career,
	file: NewsFile,
	row: WeekSpan,
	shared: SharedRows,
) {
	if (row.end === row.position) return 0;
	const known = weights.get(file) ?? new Map<number, number>();
	weights.set(file, known);
	const weight =
		known.get(row.position) ??
		toldIn(career, file, row, shared).items.reduce(
			(sum, { importance }) => sum + importance,
			0,
		);
	if (row.end !== undefined) known.set(row.position, weight);
	return weight;
}

/** How much each week of `year` that is over told; `null` if it has none. */
export function careerNewsSeason(
	career: Career,
	file: NewsFile,
	year = career.season.season?.year,
): CareerNewsSeason | null {
	if (!file.newsWeeks().some((row) => row.year === year)) return null;
	const shared = sharedRows(file);
	return {
		year: year as number,
		weeks: closedWeeks(career, file)
			.filter((row) => row.year === year)
			.map((row) => ({
				week: row.week,
				monday: mondayOf(row.year, row.week),
				weight: weightOf(career, file, row, shared),
			})),
	};
}
