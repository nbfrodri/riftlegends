import type { CareerTeamRanking } from "@rift-legends/contracts";

// The club's weeks laid out for the chart (plan 51, U4): one slot per week
// that moved the ranking, so breaks leave no hole, and the seasons apart.

export type RankedWeek = CareerTeamRanking["weeks"][number] & {
	readonly week: number;
};

export interface TimelineRow extends RankedWeek {
	readonly slot: number;
}

interface SeasonSpan {
	readonly year: number;
	/** Slots of its first and last weeks. */
	readonly first: number;
	readonly last: number;
}

/** Closed weeks only: the initial place has no week of its own. */
export const rankedWeeks = (weeks: CareerTeamRanking["weeks"]) =>
	weeks.filter((row): row is RankedWeek => row.week !== null);

export function rankingTimeline(weeks: CareerTeamRanking["weeks"]) {
	const rows = rankedWeeks(weeks).map(
		(row, slot): TimelineRow => ({ ...row, slot }),
	);
	const seasons: SeasonSpan[] = [];
	for (const { year, slot } of rows) {
		const current = seasons.at(-1);
		if (current?.year === year)
			seasons[seasons.length - 1] = { ...current, last: slot };
		else seasons.push({ year, first: slot, last: slot });
	}
	return { rows, seasons };
}

const STEPS = [5, 10, 25, 50];
/** Steps that fit the shortest chart. */
const MAX_STEPS = 6;

/** Round places from 1 to at least the 10th, enough to hold the worst one. */
export function placeAxis(worst: number): number[] {
	const floor = Math.max(worst, 10);
	const step = STEPS.find((size) => floor <= size * MAX_STEPS) ?? 100;
	const count = Math.ceil(floor / step);
	return [1, ...Array.from({ length: count }, (_, i) => (i + 1) * step)];
}
