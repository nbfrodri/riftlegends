import { add, type Fixed, fromInt, mul, SCALE } from "../math/fixed";
import { max } from "../math/int";

// Plan 16, §5 (F1, F2 and F5): what a player has won and how well known it
// makes him. Points are fixed point, because a lost final is half its title.
// The figures are starting values, to calibrate in #1696 (B3, B8 and B10).

/** From the most to the least important. */
export const HONOUR_EVENTS = ["worlds", "msi", "firstStand", "league"] as const;
export type HonourEvent = (typeof HONOUR_EVENTS)[number];

export const AWARD_KINDS = [
	"leagueMvp",
	"finalsMvp",
	"allPro1",
	"allPro2",
	"allPro3",
] as const;
type AwardKind = (typeof AWARD_KINDS)[number];

const EVENT_POINTS: Readonly<Record<HonourEvent, number>> = {
	worlds: 10,
	msi: 5,
	firstStand: 5,
	league: 3,
};
const AWARD_POINTS: Readonly<Record<AwardKind, number>> = {
	leagueMvp: 3,
	finalsMvp: 2,
	allPro1: 1,
	allPro2: 1,
	allPro3: 1,
};
/** The level from which the best one of a career counts, at half a point each. */
const KNOWN_FROM_LEVEL = 75;
const HALF = (SCALE / 2) as Fixed;

/** Least points of each level, from the highest. */
const POPULARITY_LEVELS = [
	["legend", 50],
	["star", 25],
	["popular", 12],
	["known", 4],
] as const;
type PopularityLevel = (typeof POPULARITY_LEVELS)[number][0] | "unknown";

export interface Honour {
	readonly event: HonourEvent;
}

export interface Honours<Won extends Honour = Honour> {
	/** Only those of competitions he played a game in (plan 27, D1). */
	readonly titles: readonly Won[];
	readonly lostFinals: readonly Won[];
}

/** A career so far, real years included; what is not recorded is 0. */
export interface PlayerRecord extends Honours {
	readonly awards: Readonly<Record<AwardKind, number>>;
	/** Seasons with 20 or more games in a main league. */
	readonly starterYears: number;
	/** Highest level of his career, 0..100. */
	readonly peakLevel: number;
}

interface Popularity {
	readonly points: Fixed;
	readonly level: PopularityLevel;
	/** They add up to `points`. */
	readonly parts: Readonly<
		Record<"honours" | "awards" | "starterYears" | "peakLevel", Fixed>
	>;
}

const eventPoints = (honours: readonly Honour[]) =>
	fromInt(honours.reduce((sum, { event }) => sum + EVENT_POINTS[event], 0));

/** Points of the titles, and half of them for each lost final (F2). */
export const honourPoints = ({ titles, lostFinals }: Honours): Fixed =>
	add(eventPoints(titles), mul(eventPoints(lostFinals), HALF));

export const popularityLevel = (points: Fixed): PopularityLevel =>
	POPULARITY_LEVELS.find(([, least]) => points >= fromInt(least))?.[0] ??
	"unknown";

/** Whether a free agent streams: from «popular» up (L5). */
export const hostsStream = (points: Fixed): boolean =>
	!["unknown", "known"].includes(popularityLevel(points));

export function popularity(record: PlayerRecord): Popularity {
	const parts = {
		honours: honourPoints(record),
		awards: fromInt(
			AWARD_KINDS.reduce(
				(sum, kind) => sum + AWARD_POINTS[kind] * record.awards[kind],
				0,
			),
		),
		starterYears: fromInt(record.starterYears),
		peakLevel: mul(fromInt(max(0, record.peakLevel - KNOWN_FROM_LEVEL)), HALF),
	};
	const points = Object.values(parts).reduce(add);
	return { points, level: popularityLevel(points), parts };
}
