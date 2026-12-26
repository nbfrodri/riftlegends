import {
	type CareerNews,
	NEWS_MAX,
	type NewsClass,
	type NewsItem,
	type NewsWeekRef,
} from "@rift-legends/contracts";
import { byId } from "../awards";
import type { Career } from "../career";
import { dayReached } from "../day-reached";
import { type CareerWeek, mondayOf, weekOf } from "../weeks";
import {
	awards,
	extraPlaces,
	fans,
	numberOne,
	titles,
	upsets,
} from "./competitions";
import { acclaimed, inDanger, managers, transfers } from "./people";
import { type NewsFile, type NewsWeek, readWeek } from "./read";
import { itemOf, type NewsSource } from "./story";

// The news of a week (plan 22; #2043): each class has a source that tells
// stories of the week's facts, and the best ones are chosen here. Nothing is
// saved: the same facts give the same news (C1).

const SOURCES: Readonly<Record<NewsClass, NewsSource>> = {
	title: titles,
	awards,
	transfer: transfers,
	manager: managers,
	upset: upsets,
	ranking: numberOne,
	fans,
	popularity: acclaimed,
	places: extraPlaces,
	danger: inDanger,
};

/** The most of a class in a week, but for the user's own (N2). */
const MAX_OF_CLASS = 3;
const CLOSENESS = ["own", "league", "world"];

/** The facts any class reads, and those that tell the day of the others. */
const FACTS = [
	...new Set([
		"competition.seriesRecorded",
		...Object.values(SOURCES).flatMap(({ facts }) => facts),
	]),
];

/** The most important first, then the closest and the latest. */
const inOrder = (a: NewsItem, b: NewsItem) =>
	b.importance - a.importance ||
	CLOSENESS.indexOf(a.closeness) - CLOSENESS.indexOf(b.closeness) ||
	b.day - a.day ||
	byId(a.id, b.id);

/** The best story of each event, in order. */
function storiesOf(week: NewsWeek) {
	const events = new Set<string>();
	return Object.values(SOURCES)
		.flatMap(({ tell }) => tell(week))
		.map((story) => ({ event: story.event, item: itemOf(week, story) }))
		.sort((a, b) => inOrder(a.item, b.item))
		.flatMap(({ event, item }) => {
			if (events.has(event)) return [];
			events.add(event);
			return [item];
		});
}

/** The user's own, and the best of the rest while there is room (N2). */
export function chosenOf(items: readonly NewsItem[]) {
	const chosen = items
		.filter(({ closeness }) => closeness === "own")
		.slice(0, NEWS_MAX);
	const told = new Map<NewsClass, number>();
	for (const item of items) {
		if (chosen.length === NEWS_MAX) break;
		const count = told.get(item.class) ?? 0;
		if (item.closeness === "own" || count === MAX_OF_CLASS) continue;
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

/** The one item Home tells, if any is about the user (D3). */
function noticeOf(career: Career, items: readonly NewsItem[]) {
	const people = negotiatedWith(career);
	const own = items.find(
		(item) =>
			item.closeness === "own" || item.people.some(({ id }) => people.has(id)),
	);
	return own?.id ?? null;
}

/** The weeks whose Sunday is over, or whose season is. */
function closedWeeks(career: Career, weeks: readonly CareerWeek[]) {
	const last = weeks.at(-1);
	const reached = dayReached({ career });
	const over =
		last && (reached === undefined || weekOf(last.year, reached) > last.week);
	return over ? weeks : weeks.slice(0, -1);
}

/** The news of the week `at`, or of the last one; `null` if it is not over. */
export function careerNews(
	career: Career,
	file: NewsFile,
	at?: NewsWeekRef,
): CareerNews | null {
	const weeks = file.newsWeeks();
	const closed = closedWeeks(career, weeks);
	const index = at
		? closed.findIndex(({ year, week }) => year === at.year && week === at.week)
		: closed.length - 1;
	const row = closed[index];
	if (!row) return null;
	const { year, week } = row;
	const read = readWeek(career, file, row, weeks[index + 1]?.position, FACTS);
	const items = chosenOf(storiesOf(read));
	return {
		year,
		week,
		monday: mondayOf(year, week),
		items,
		notice: index === closed.length - 1 ? noticeOf(career, items) : null,
		weeks: closed.map((past) => ({ year: past.year, week: past.week })),
	};
}
