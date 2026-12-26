import {
	AWARD_KINDS,
	type AwardKind,
	type CareerPlayerHonours,
	type HONOUR_EVENTS,
	type PastHonours,
	type PopularityLevel,
	type PopularityParts,
} from "@rift-legends/contracts";
import { add, type Fixed, fromInt, mul, SCALE } from "../math/fixed";
import { idiv, max } from "../math/int";

// Plan 16, §5 (F1, F2 and F5): what a player has won and how well known it
// makes him. Points are fixed point, because a lost final is half its title.
// The figures are starting values, to calibrate in #1696 (B3, B8 and B10).
// That count is the legacy, which never falls. How popular he is today does,
// and is told apart (plan 30, fans and prestige, §5; #2016).

export type HonourEvent = (typeof HONOUR_EVENTS)[number];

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
const LEAST_POINTS = [
	["legend", 50],
	["star", 25],
	["popular", 12],
	["known", 4],
] as const;
/** The same of today's popularity, which is no legend's: that is the legacy. */
export const TODAY_LEVELS = [
	["star", 18],
	["popular", 9],
	["known", 4],
] as const;

/**
 * How much of what he won still counts today, in per cent: that of the last
 * season that closed, of the one before it, and so on. What he wins in the one
 * in play counts whole at once.
 */
const MEMORY = [100, 80, 60, 40, 20];
/** Of all he won, in per cent, what is never forgotten. */
const LEGACY_SHARE = 20;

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

/** What a player won, each with its year. */
export interface WonByYear extends Pick<PastHonours, "starterYears"> {
	readonly titles: readonly (Honour & { readonly year: number })[];
	readonly lostFinals: WonByYear["titles"];
	readonly awards: readonly Pick<
		PastHonours["awards"][number],
		"award" | "year"
	>[];
}

interface Popularity {
	readonly points: Fixed;
	readonly level: PopularityLevel;
	/** They add up to `points`. */
	readonly parts: Readonly<Record<keyof PopularityParts, Fixed>>;
}

const eventPoints = (honours: readonly Honour[]) =>
	fromInt(honours.reduce((sum, { event }) => sum + EVENT_POINTS[event], 0));

/** Points of the titles, and half of them for each lost final (F2). */
export const honourPoints = ({ titles, lostFinals }: Honours): Fixed =>
	add(eventPoints(titles), mul(eventPoints(lostFinals), HALF));

const levelIn = <T extends string>(
	table: readonly (readonly [T, number])[],
	points: Fixed,
) => table.find(([, least]) => points >= fromInt(least))?.[0] ?? "unknown";

export const popularityLevel = (points: Fixed): PopularityLevel =>
	levelIn(LEAST_POINTS, points);

/** Whether a free agent streams: from «popular» up (L5). */
export const hostsStream = (points: Fixed): boolean =>
	!["unknown", "known"].includes(popularityLevel(points));

const levelPoints = (level: number) =>
	mul(fromInt(max(0, level - KNOWN_FROM_LEVEL)), HALF);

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
		peakLevel: levelPoints(record.peakLevel),
	};
	const points = Object.values(parts).reduce(add);
	return { points, level: popularityLevel(points), parts };
}

/** The record of a player who won `won` and whose best level was `peakLevel`. */
export const recordOf = (won: WonByYear, peakLevel: number): PlayerRecord => ({
	titles: won.titles,
	lostFinals: won.lostFinals,
	awards: Object.fromEntries(
		AWARD_KINDS.map((kind) => [
			kind,
			won.awards.filter(({ award }) => award === kind).length,
		]),
	) as Record<AwardKind, number>,
	starterYears: won.starterYears.length,
	peakLevel,
});

/** What he won in the years that `counts` takes. */
export function wonIn(
	{ titles, lostFinals, awards, starterYears }: WonByYear,
	counts: (year: number) => boolean,
): WonByYear {
	const of = <T extends { readonly year: number }>(rows: readonly T[]) =>
		rows.filter(({ year }) => counts(year));
	return {
		titles: of(titles),
		lostFinals: of(lostFinals),
		awards: of(awards),
		starterYears: starterYears.filter(counts),
	};
}

const pointsOf = (won: WonByYear) => popularity(recordOf(won, 0)).points;

/** Points are whole halves, so no share of one in per cent is rounded. */
const share = (points: Fixed, percent: number) =>
	idiv(points * percent, 100) as Fixed;

/**
 * How popular a player is in `season` (J1 to J4): what he won in the last
 * years, a share of all he ever won and, if he is or was a starter in the last
 * season, his `level`.
 */
export function todayPopularity(
	won: WonByYear,
	{ season, level }: { readonly season: number; readonly level: number },
): CareerPlayerHonours["today"] & { readonly points: Fixed } {
	const closed = season - 1;
	const plays = won.starterYears.some((year) => year >= closed);
	const parts = {
		recent: MEMORY.map((percent, ago) =>
			share(
				pointsOf(wonIn(won, (year) => max(0, closed - year) === ago)),
				percent,
			),
		).reduce(add),
		legacy: share(pointsOf(won), LEGACY_SHARE),
		level: plays ? levelPoints(level) : fromInt(0),
	};
	const points = Object.values(parts).reduce(add);
	return { points, level: levelIn(TODAY_LEVELS, points), parts };
}
