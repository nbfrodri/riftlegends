import { z } from "zod";
import { stageNameSchema } from "../competition/format";
import { money } from "../finance";
import { playerId, staffId } from "../ids";
import { ROLES } from "../roles";
import { dilemmaOutcome, dilemmaPledge, situation } from "./dilemmas";
import { aiManager } from "./managers";
import { competitionId, teamId } from "./schemas";

// The weekly news of a career (plan 22; #2043). Each item hangs from a saved
// fact and tells only named values of a closed list, so no text can add an
// opinion, a reason or anything private about a real person (N5).

/** The texts of each class: one key of the catalogues for each and variant. */
export const NEWS_TEMPLATES = {
	/** Of the year, and of a split that is not its last one. */
	title: ["title", "titleMvp", "titleSplit", "titleSplitMvp"],
	awards: ["awards"],
	/** How an international goes, one of the first four each week. */
	event: [
		"eventDraw",
		"eventThrough",
		"eventUnbeaten",
		"eventOut",
		"eventFinalist",
	],
	qualified: ["qualified"],
	/**
	 * The end of a stage with a table: a regular season, or another by its name;
	 * the last three, of the user's club.
	 */
	regular: [
		"regular",
		"regularAll",
		"group",
		"groupAll",
		"regularThrough",
		"regularOut",
		/** Of the goal of its split, with more to play in the league. */
		"regularMissed",
	],
	playoffs: ["playoffsOut", "playoffsFinal", "playoffsEnd"],
	streak: ["streakWins", "streakLosses"],
	weekly: ["weekly"],
	balance: ["balance"],
	reunion: ["reunion"],
	youngster: ["youngster"],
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
	danger: [
		"danger",
		"dangerUnnamed",
		/** The same when missing the next objective alone sacks them. */
		"dangerNext",
		"dangerNextUnnamed",
	],
	/** How a decision of the user's ended (plan 55); the last three, in nothing. */
	decision: [
		"decisionKept",
		"decisionBroken",
		"decisionWon",
		"decisionLost",
		"decisionLeft",
		"decisionSacked",
		"decisionGone",
	],
} as const;
export type NewsClass = keyof typeof NEWS_TEMPLATES;
export type NewsTemplate = (typeof NEWS_TEMPLATES)[NewsClass][number];
/** How many ways each template is told in. */
export const NEWS_VARIANTS = 2;

/** The most items a week tells (N2). */
export const NEWS_MAX = 8;
/** The most series of a streak that are drawn. */
export const NEWS_RUN = 8;

const manager = aiManager.pick({ id: true, nick: true });

const seriesSide = z.strictObject({
	club: teamId,
	player: playerId.nullable(),
	games: z.int().min(0),
});

const weekRating = z.int().min(0).max(100);

/** Everything a text can name. */
const values = z.strictObject({
	club: teamId.optional(),
	/** The other club: that lost, sold, was number one or he left. */
	rival: teamId.optional(),
	player: playerId.optional(),
	staff: staffId.optional(),
	manager: manager.optional(),
	/** Who takes the club that `manager` leaves, or that had nobody. */
	hired: manager.optional(),
	competition: competitionId.optional(),
	/** The split of `competition` that was won, or that someone is out of. */
	split: stageNameSchema.shape.split,
	/** The table that ended, if it is not a regular season, by its name. */
	stage: stageNameSchema.shape.stage.optional(),
	/** What its split decides, when that says more than the split. */
	goal: stageNameSchema.shape.stage.optional(),
	/** The team of the season or the week, in lineup order. */
	players: z.array(playerId).max(5).optional(),
	leagues: z.array(competitionId).optional(),
	/** Who is out, goes through, has not lost or goes, the user's club first. */
	clubs: z.array(teamId).optional(),
	/** The clubs still in, or the series of a streak. */
	count: z.int().min(1).optional(),
	place: z.int().min(1).optional(),
	percent: z.int().min(0).max(100).optional(),
	fee: money.optional(),
	/** All that `club` paid in a window. */
	spent: money.optional(),
	/** The mean of `player` in the week, in tenths of a point. */
	rating: weekRating.optional(),
	age: z.int().min(0).optional(),
	/** The games of the series, `club` first. */
	score: z.tuple([z.int().min(0), z.int().min(0)]).optional(),
	/** The situation of a decision, and what was promised or bet in it. */
	decision: situation.optional(),
	pledge: dilemmaPledge.optional(),
});
export type NewsValues = z.infer<typeof values>;

/** What the screen draws of an item, by `kind`: a new class may add its own. */
const figure = z.discriminatedUnion("kind", [
	/** A series, its winner first, each with its best player of it. */
	z.strictObject({
		kind: z.literal("series"),
		sides: z.tuple([seriesSide, seriesSide]),
		/** What the ranking gave the winner, from 0 to 10,000. */
		chance: z.int().min(0).max(10_000),
	}),
	/** Someone who changes club: `null`, none. */
	z.strictObject({
		kind: z.literal("move"),
		from: teamId.nullable(),
		to: teamId.nullable(),
		/** The last season of the contract, if its fact says it. */
		until: z.int().nullable(),
	}),
	/**
	 * The team of the season or the week, in lineup order, with the club each
	 * played for.
	 */
	z.strictObject({
		kind: z.literal("lineup"),
		players: z
			.array(
				z.strictObject({
					player: playerId,
					club: teamId,
					role: z.enum(ROLES),
					/** Only of the week. */
					rating: weekRating.optional(),
				}),
			)
			.max(5),
	}),
	/** A few clubs of a ranking, the first one first. */
	z.strictObject({
		kind: z.literal("table"),
		/**
		 * World ranking points, or in dollars, what the fans bring in a year or
		 * what was paid for players in a window; or the series won in a stage.
		 */
		unit: z.enum(["points", "fans", "spent", "wins"]),
		rows: z.array(
			z.strictObject({
				club: teamId,
				place: z.int().min(1),
				value: z.int().min(0),
				/** The user's club of that day. */
				own: z.boolean(),
			}),
		),
	}),
	/** How much the board trusts its manager, from 0 to 10,000. */
	z.strictObject({
		kind: z.literal("trust"),
		club: teamId,
		share: z.int().min(0).max(10_000),
	}),
	/** The clubs of a competition, those that are out too. */
	z.strictObject({
		kind: z.literal("clubs"),
		clubs: z.array(z.strictObject({ club: teamId, isOut: z.boolean() })),
	}),
	/**
	 * Leagues with a place in an event: one more, and the club that won it for
	 * them, or each of the clubs that go.
	 */
	z.strictObject({
		kind: z.literal("places"),
		leagues: z.array(
			z.strictObject({ league: competitionId, club: teamId.nullable() }),
		),
	}),
	/** The last series of a streak, the first one first, its club's games first. */
	z.strictObject({
		kind: z.literal("run"),
		series: z
			.array(
				z.strictObject({
					rival: teamId,
					score: z.tuple([z.int().min(0), z.int().min(0)]),
				}),
			)
			.max(NEWS_RUN),
	}),
	/** How a decision ended, with what that gave or took. */
	z.strictObject({
		kind: z.literal("outcome"),
		outcome: dilemmaOutcome,
		amounts: z.array(
			z.strictObject({
				kind: z.enum(["transfers", "wageCap"]),
				season: z.enum(["this", "next"]),
				amount: z.int(),
			}),
		),
	}),
]);
export type NewsFigure = z.infer<typeof figure>;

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
	/** `null` when its people and clubs say it all. */
	figure: figure.nullable(),
	/** Everyone and every club it is about, in the order it names them. */
	people: z.array(
		z.strictObject({
			kind: z.enum(["player", "staff", "manager"]),
			id: z.string().min(1),
		}),
	),
	clubs: z.array(teamId),
	/**
	 * The clubs that are drawn whole, each with who played its last game until
	 * the week ended, in lineup order.
	 */
	fives: z.array(
		z.strictObject({ club: teamId, players: z.array(playerId).max(5) }),
	),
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
	/** The most important first; empty if nothing happened. */
	items: z.array(newsItem).max(NEWS_MAX),
	/** The item Home tells, of the last week only and about the user (D3). */
	notice: z.string().nullable(),
	/** After a week in which nothing was played, the next series there is. */
	resumes: z
		.strictObject({ competition: competitionId, day: z.int() })
		.nullable(),
	/** Every week that is over, the oldest first. */
	weeks: z.array(newsWeek),
});
export type CareerNews = z.infer<typeof newsView>;

/** The line of a season: how much each week that is over had to tell. */
export const newsSeasonView = z.strictObject({
	year: z.int(),
	weeks: z.array(
		z.strictObject({
			week: z.int().min(0),
			monday: z.int(),
			/** The importance of its items added up; 0, a week without news. */
			weight: z
				.int()
				.min(0)
				.max(NEWS_MAX * 3),
		}),
	),
});
export type CareerNewsSeason = z.infer<typeof newsSeasonView>;
