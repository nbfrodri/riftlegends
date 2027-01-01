import { z } from "zod";

// Plan 27, R1 (#1721): what the real players won before the career, as the
// content and the copy of each career hold it. A competition is kept once and
// the players point at it by its place in the list.

const text = z.string().min(1);

/** From the most to the least important. */
export const HONOUR_EVENTS = ["worlds", "msi", "firstStand", "league"] as const;
export const AWARD_KINDS = [
	"leagueMvp",
	"finalsMvp",
	"allPro1",
	"allPro2",
	"allPro3",
] as const;
export type AwardKind = (typeof AWARD_KINDS)[number];

export const honourFinalist = z.strictObject({
	/** Its name of that time. */
	name: text,
	/** The present club: the id of its team while it plays in a top league. */
	id: text,
});

export const honourCompetition = z.strictObject({
	year: z.int().positive(),
	event: z.enum(HONOUR_EVENTS),
	/** Its name of that time, one for each split: `EU LCS 2018 Spring`. */
	name: text,
	/** Absent without a final on record; its awards still count. */
	champion: honourFinalist.exactOptional(),
	runnerUp: honourFinalist.exactOptional(),
});
export type HonourCompetition = z.output<typeof honourCompetition>;

const index = z.int().min(0);
const playerHonours = z
	.strictObject({
		player: text,
		/** Only of the competitions the player played a game of (D1). */
		titles: z.array(index),
		lostFinals: z.array(index),
		awards: z.array(z.tuple([index, z.enum(AWARD_KINDS)])),
		/** Years with 20 or more games in main leagues. */
		starterYears: z.array(z.int().positive()),
	})
	.refine(
		({ titles, lostFinals }) =>
			new Set([...titles, ...lostFinals]).size ===
			titles.length + lostFinals.length,
		{ message: "A competition is won or its final lost, once" },
	)
	.refine(
		({ awards }) =>
			new Set(awards.map((award) => award.join())).size === awards.length,
		{ message: "An award is given once in a competition" },
	);

/** Who won nothing and was never a starter is left out. */
export const realHonours = z
	.strictObject({
		competitions: z.array(honourCompetition),
		players: z.array(playerHonours),
	})
	.refine(
		({ competitions, players }) =>
			players.every(
				({ titles, lostFinals, awards }) =>
					titles.every((at) => competitions[at]?.champion) &&
					lostFinals.every((at) => competitions[at]?.runnerUp) &&
					awards.every(([at]) => competitions[at]),
			),
		{ message: "An honour is of a competition of the list" },
	);
export type RealHonours = z.output<typeof realHonours>;

/** A title or a lost final, real or of the career. */
export interface PastResult {
	readonly year: number;
	readonly event: (typeof HONOUR_EVENTS)[number];
	/** The international or the league by its id of today, whatever the year. */
	readonly tournament: string;
	/** A real one by its name of that time; one of the career by its id. */
	readonly competition: string;
	/** The team by its name of that time, and its present club by its id. */
	readonly team: string;
	readonly club: string;
}
interface PastAward extends Omit<PastResult, "tournament" | "team" | "club"> {
	readonly award: AwardKind;
}

export interface PastHonours {
	readonly titles: readonly PastResult[];
	readonly lostFinals: readonly PastResult[];
	readonly awards: readonly PastAward[];
	/** Years with 20 or more games in main leagues. */
	readonly starterYears: readonly number[];
}

/** What a player has won, with the real years apart (plan 27, R2). */
export interface PlayerPast {
	/** `null` in a career whose content copy has no real honours (R3). */
	readonly real: PastHonours | null;
	readonly career: PastHonours;
}

/** How well known a player is, from the least to the most (plan 16, F5). */
export const POPULARITY_LEVELS = [
	"unknown",
	"known",
	"popular",
	"star",
	"legend",
] as const;
export type PopularityLevel = (typeof POPULARITY_LEVELS)[number];

/** What a popularity is worked out of, each with its points. */
export type PopularityParts = Readonly<
	Record<"honours" | "awards" | "starterYears" | "peakLevel", number>
>;

/** The words of today's popularity: «legend» is only of the legacy. */
export type TodayLevel = Exclude<PopularityLevel, "legend">;

/** Popularity in fixed point, and how high it is over the four words, 0 to 4. */
interface PopularityMark {
	readonly points: number;
	readonly height: number;
}

/** How today's popularity got here and where it goes (plan 30; #2019). */
export interface PopularityCourse {
	/** Against the start of last season. */
	readonly direction: "up" | "steady" | "down";
	/**
	 * What it was as each year started, from the one before he won anything, and
	 * today's last. There are always two at least.
	 */
	readonly years: readonly (PopularityMark & {
		readonly year: number;
		/** The most important international he won in the year. */
		readonly cup: string | null;
		/** Before the career, whose level then nobody kept: with its first one. */
		readonly estimated: boolean;
	})[];
	/** What is forgotten in a year in which he wins nothing. */
	readonly forgotten: number;
	/** The next word and the points it is away; `null` from the highest. */
	readonly next: {
		readonly level: TodayLevel;
		readonly missing: number;
	} | null;
	/** The word below and the points over it; `null` from the lowest. */
	readonly below: {
		readonly level: TodayLevel;
		readonly margin: number;
	} | null;
}

/** `career.playerHonours`: what a player won and how popular it makes them. */
export interface CareerPlayerHonours extends PlayerPast {
	/**
	 * How popular the player is today, which rises and falls, as `popularity`
	 * does not: that is their legacy (plan 30, fans and prestige, §5). Fixed
	 * point too; the parts are what they won in the last years, the share of all
	 * they won that is never forgotten and their level while a starter.
	 */
	readonly today: {
		readonly points: number;
		readonly level: TodayLevel;
		readonly parts: Readonly<Record<"recent" | "legacy" | "level", number>>;
	};
	readonly course: PopularityCourse;
	/** Points and parts in fixed point, scale 10,000 (plan 16, U2). */
	readonly popularity: {
		readonly points: number;
		readonly level: PopularityLevel;
		readonly parts: PopularityParts;
		readonly starterYears: number;
		/** Highest level of their career, 0..100. */
		readonly peakLevel: number;
	};
}
