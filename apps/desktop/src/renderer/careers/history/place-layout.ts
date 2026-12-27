import { countsOf } from "../../competition/honour-counts";
import type { Honour, PastPerson } from "./history-view";

// The places of a club in its league, year by year, with its trophies over
// them (plan 27): where each thing goes, in pixels from the top.

export interface ChartYear {
	readonly year: number;
	/** In its league; `null` for the real years, which have none on record. */
	readonly place: number | null;
	readonly titles: readonly Honour[];
	readonly lostFinals: readonly Honour[];
	readonly coach: PastPerson | null;
}

interface Trophy {
	readonly tournament: string;
	readonly count: number;
	readonly won: boolean;
}

/** From the first place to the last one shown. */
const LANE = 96;
/** The last place is the 5th at least, so that a 2nd is not the bottom. */
const WORST = 5;
/** Years there is room for in a young career. */
const YEARS = 10;
const TILE = 30;
const TILE_GAP = 3;
/** The most the trophies take over the best place. */
const TROPHIES = 4 * (TILE + TILE_GAP);
/** Half the badge of a place, with some air. */
const BADGE = 16;
const UNDER = 18;

/** Lost finals on top; the most important title, next to the place. */
const stackOf = ({ titles, lostFinals }: ChartYear): Trophy[] =>
	[
		...countsOf(titles).map(([tournament, count]) => ({
			tournament,
			count,
			won: true,
		})),
		...countsOf(lostFinals).map(([tournament, count]) => ({
			tournament,
			count,
			won: false,
		})),
	].reverse();

export function placeLayout(years: readonly ChartYear[]) {
	const stacks = years.map(stackOf);
	const highest = Math.max(1, ...stacks.map(({ length }) => length));
	const step = Math.min(TILE + TILE_GAP, TROPHIES / highest);
	const top = highest * step + BADGE;
	const worst = Math.max(WORST, ...years.map(({ place }) => place ?? 0));
	return {
		columns: Math.max(YEARS, years.length),
		stacks,
		/** The side of a trophy, without the gap over it. */
		tile: step - TILE_GAP,
		/** The middle of a place. */
		y: (place: number) => top + ((place - 1) * LANE) / (worst - 1),
		/** Where the chart ends and the years start. */
		floor: top + LANE + UNDER,
	};
}

/** Each head coach and the years in a row they were there. */
export function coachSpells(years: readonly ChartYear[]) {
	const spells: { coach: PastPerson; from: number; to: number }[] = [];
	for (const { year, coach } of years) {
		if (!coach) continue;
		const last = spells.at(-1);
		if (last?.coach.id === coach.id && last.to === year - 1) last.to = year;
		else spells.push({ coach, from: year, to: year });
	}
	return spells;
}
