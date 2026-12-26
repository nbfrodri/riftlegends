import { z } from "zod";
import { money } from "../finance";
import { playerId, staffId } from "../ids";
import { aiManager } from "./managers";
import { competitionId, teamId } from "./schemas";

// The weekly news of a career (plan 22; #2043). Each item hangs from a saved
// fact and tells only named values of a closed list, so no text can add an
// opinion, a reason or anything private about a real person (N5).

/** The texts of each class: one key of the catalogues for each and variant. */
export const NEWS_TEMPLATES = {
	title: ["title", "titleMvp"],
	awards: ["awards"],
	transfer: [
		"transfer",
		"transferFree",
		"signing",
		"expired",
		"released",
		"coach",
		"coachFrom",
	],
	manager: [
		"managerSacked",
		"managerRelieved",
		"managerHired",
		/** The same of managers that have retired, whose name nobody keeps. */
		"managerGone",
		"managerChanged",
		"youSacked",
		"youJoined",
	],
	upset: ["upset"],
	ranking: ["ranking"],
	fans: ["fansUp", "fansDown"],
	popularity: ["star", "legend"],
	places: ["places"],
	danger: ["danger", "dangerUnnamed"],
} as const;
export type NewsClass = keyof typeof NEWS_TEMPLATES;
export type NewsTemplate = (typeof NEWS_TEMPLATES)[NewsClass][number];
/** How many ways each template is told in. */
export const NEWS_VARIANTS = 2;

/** The most items a week tells (N2). */
export const NEWS_MAX = 8;

const manager = aiManager.pick({ id: true, nick: true });

/** Everything a text can name. */
const values = z.strictObject({
	club: teamId.optional(),
	/** The other club: that lost, sold or was number one. */
	rival: teamId.optional(),
	player: playerId.optional(),
	staff: staffId.optional(),
	manager: manager.optional(),
	/** Who takes the club that `manager` leaves, or that had nobody. */
	hired: manager.optional(),
	competition: competitionId.optional(),
	/** The team of the season, in lineup order. */
	players: z.array(playerId).max(5).optional(),
	leagues: z.array(competitionId).optional(),
	place: z.int().min(1).optional(),
	percent: z.int().min(0).max(100).optional(),
	fee: money.optional(),
});
export type NewsValues = z.infer<typeof values>;

const templates = Object.values(NEWS_TEMPLATES).flat();
const classes = Object.keys(NEWS_TEMPLATES) as NewsClass[];

export const newsItem = z.strictObject({
	/**
	 * `class:position` of its fact, and who it is about if the fact tells of
	 * several: the same in every read, so others can hang from it (plan 55).
	 */
	id: z.string().min(1).max(256),
	class: z.enum(classes),
	template: z.enum(templates),
	variant: z
		.int()
		.min(0)
		.max(NEWS_VARIANTS - 1),
	values,
	/** Everyone and every club it is about, in the order it names them. */
	people: z.array(
		z.strictObject({
			kind: z.enum(["player", "staff", "manager"]),
			id: z.string().min(1),
		}),
	),
	clubs: z.array(teamId),
	/** 3, the most important. */
	importance: z.int().min(1).max(3),
	/** About the user's club of that day, its league or the rest. */
	closeness: z.enum(["own", "league", "world"]),
	/** The day of the season, from 0 on 1 January; negative in the preseason. */
	day: z.int(),
	/** The screen that tells more. */
	link: z.discriminatedUnion("to", [
		z.strictObject({ to: z.literal("player"), player: playerId }),
		z.strictObject({ to: z.literal("staff"), staff: staffId }),
		z.strictObject({ to: z.literal("team"), team: teamId }),
		z.strictObject({
			to: z.literal("competition"),
			competition: competitionId,
		}),
		z.strictObject({ to: z.literal("ranking") }),
	]),
});
export type NewsItem = z.infer<typeof newsItem>;

/** A week of the season `year`: 0 is the preseason and the opening days. */
export const newsWeek = z.strictObject({
	year: z.int(),
	week: z.int().min(0),
});
export type NewsWeekRef = z.infer<typeof newsWeek>;

export const newsView = newsWeek.extend({
	/** Its Monday, as a day of the season. */
	monday: z.int(),
	/** The most important first; empty in a quiet week. */
	items: z.array(newsItem).max(NEWS_MAX),
	/** The item Home tells, of the last week only and about the user (D3). */
	notice: z.string().nullable(),
	/** Every week that is over, the oldest first. */
	weeks: z.array(newsWeek),
});
export type CareerNews = z.infer<typeof newsView>;
