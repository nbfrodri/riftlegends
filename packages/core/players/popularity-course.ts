import type { PopularityCourse } from "@rift-legends/contracts";
import { fromInt, SCALE } from "../math/fixed";
import { idiv, max, min } from "../math/int";
import {
	TODAY_LEVELS,
	todayPopularity,
	type WonByYear,
	wonIn,
} from "./popularity";

// How a player's popularity got to today's and how far its next word is (plan
// 30, fans and prestige, U1; #2019). Worked out of the years of what he won.

/** What his popularity of any year is worked out of. */
export interface KnownPlayer {
	readonly won: Omit<WonByYear, "titles"> & {
		readonly titles: readonly {
			readonly event: WonByYear["titles"][number]["event"];
			readonly year: number;
			readonly tournament: string;
		}[];
	};
	/** The season in play. */
	readonly season: number;
	/** The first one of the career. */
	readonly firstSeason: number;
	readonly level: number;
	/** The ones of the closed seasons of the career, from its first. */
	readonly pastLevels: readonly number[];
}

/**
 * How popular he was when `season` started: nothing he won in it counts yet.
 * Each closed season counts the level he played it with. Nobody kept those of
 * before the career, so they take its first one.
 */
export function popularityAt(
	{ won, firstSeason, level, pastLevels }: KnownPlayer,
	season: number,
) {
	return todayPopularity(
		wonIn(won, (year) => year < season),
		{
			season,
			level: pastLevels[max(0, season - firstSeason)] ?? level,
		},
	);
}

/** The points with which the floor of the highest word is full. */
const TOP = 90;
const FLOORS = [0, ...TODAY_LEVELS.map(([, least]) => least).reverse()];
const WORDS = [
	"unknown",
	...TODAY_LEVELS.map(([word]) => word).reverse(),
] as const;

/** How many words up, each a floor as high as the others. */
function heightOf(points: number) {
	const floor = FLOORS.filter((least) => points >= fromInt(least)).length - 1;
	const least = FLOORS[floor] ?? 0;
	const room = fromInt((FLOORS[floor + 1] ?? TOP) - least);
	return (
		floor * SCALE + min(SCALE, idiv((points - fromInt(least)) * SCALE, room))
	);
}

/** From how many points a change is told: less is not seen. */
const NOTABLE = fromInt(1);

/** The best international of the year; the leagues have no room. */
const cupOf = ({ titles }: KnownPlayer["won"], year: number) =>
	(["worlds", "msi", "firstStand"] as const)
		.map((event) =>
			titles.find((title) => title.year === year && title.event === event),
		)
		.find((title) => title)?.tournament ?? null;

export function popularityCourse(player: KnownPlayer): PopularityCourse {
	const { won, season, firstSeason, level } = player;
	const today = todayPopularity(won, { season, level });
	const first = [
		...won.titles.map(({ year }) => year),
		...won.lostFinals.map(({ year }) => year),
		...won.awards.map(({ year }) => year),
		...won.starterYears,
	].reduce((least, year) => min(least, year), season - 1);
	const years = Array.from({ length: season - first + 1 }, (_, index) => {
		const year = first + index;
		const { points } = year === season ? today : popularityAt(player, year);
		return {
			year,
			points,
			height: heightOf(points),
			cup: cupOf(won, year),
			estimated: year < firstSeason,
		};
	});
	const change = today.points - (years.at(-2)?.points ?? 0);
	const later = todayPopularity(won, { season: season + 1, level });
	const floor = WORDS.indexOf(today.level);
	const next = WORDS[floor + 1];
	const below = WORDS[floor - 1];
	return {
		direction:
			change >= NOTABLE ? "up" : change <= -NOTABLE ? "down" : "steady",
		years,
		forgotten: max(0, today.parts.recent - later.parts.recent),
		next: next
			? { level: next, missing: fromInt(FLOORS[floor + 1] ?? 0) - today.points }
			: null,
		below: below
			? { level: below, margin: today.points - fromInt(FLOORS[floor] ?? 0) }
			: null,
	};
}
