import { z } from "zod";
import { competitionViews } from "../competition/views";
import { contentSet } from "../draft/index";
import { money } from "../finance";
import { playerId, staffId } from "../ids";
import { ROLES } from "../roles";
import { staffPost } from "../staff";
import { careerFinances, seasonAdjustment } from "./finances";
import { aiManager } from "./managers";
import { openRequest } from "./market";
import {
	boardObjective,
	careerEnd,
	competitionId,
	offerId,
	offerKind,
	placementObjective,
	qualifyObjective,
	teamId,
	verdictGrade,
} from "./schemas";

const count = z.int().min(0);
const reputationPart = z.strictObject({ points: count, max: count });
const reputation = z.strictObject({
	value: z.int().min(0).max(10000),
	/** The closed seasons it counts; 0 while the first club stands in. */
	seasons: count,
	parts: z.strictObject({
		placements: reputationPart,
		titles: reputationPart,
		level: reputationPart,
	}),
});
const managerName = aiManager.pick({ id: true, nick: true });
const status = z.enum(["pending", "met", "missed"]);
const level = z.int().min(0).max(100);
const nationality = z.string().optional();
const clubPlayer = z.strictObject({
	id: playerId,
	handle: z.string(),
	role: z.enum(ROLES),
	level,
	nationality,
});
const clubStaff = z.strictObject({
	id: staffId,
	name: z.string(),
	post: staffPost,
	/** In that post. */
	level,
	/** Whether some of the attributes behind the level are estimated. */
	estimated: z.boolean(),
	nationality,
});
const scheduleSlot = competitionViews.schedule.element.shape;

/** What a verdict moved the trust when it came; absent with the sacking off. */
const moved = z.int().optional();

/**
 * How much a board trusts its manager, from 0 to 10,000, and the seasons that
 * moved it (plan 14 §6, T4; plan 52, part A).
 */
const board = z.strictObject({
	trust: z.int().min(0).max(10000),
	steps: z.array(
		z.strictObject({
			season: z.int(),
			objectives: z.array(
				z.strictObject({
					id: z.string(),
					met: z.boolean(),
					grade: verdictGrade.optional(),
					/** What it moved the trust when it came: they add up to the step's. */
					moved: z.int(),
				}),
			),
			delta: z.int(),
			trust: z.int().min(0).max(10000),
		}),
	),
	/** The first year with the club: the board cannot sack in it (D10). */
	protected: z.boolean(),
	/** Another season of more than half missed would sack them (M2). */
	inDanger: z.boolean(),
	/** Missing the next objective sacks at once, with no other season needed. */
	nextMissSacks: z.boolean(),
});
export type CareerBoard = z.infer<typeof board>;

/** What `career.overview` and `career.teams` answer (plan 14, I1 and E1). */
export const careerViews = {
	overview: z.strictObject({
		team: teamId,
		preseason: z.boolean(),
		/** The content set the career copied; its screens read that copy (K2). */
		content: contentSet,
		year: z.int(),
		/** The day the career is at, or `null` once its season is over. */
		day: z.int().nullable(),
		/** The team's next series; `null` when it has none left to play. */
		next: z
			.strictObject({
				/** The id of `competition.schedule`. */
				series: scheduleSlot.id,
				competition: competitionId,
				stage: scheduleSlot.stage,
				day: count,
				bestOf: scheduleSlot.bestOf,
				round: scheduleSlot.round,
				/** The fearless mode of its competition (#816). */
				fearless: z.enum(["hard", "soft", "off"]),
				/** `null` while the rival is not known yet. */
				opponent: teamId.nullable(),
			})
			.nullable(),
		objectives: z.array(
			z.discriminatedUnion("kind", [
				placementObjective.extend({
					status,
					placement: z.int().min(1).optional(),
					grade: verdictGrade.optional(),
					moved,
				}),
				qualifyObjective.extend({
					status,
					qualified: competitionId.nullable().optional(),
					moved,
				}),
			]),
		),
		/** The five latest series, newest first. */
		recent: competitionViews.teamProfile.shape.recent,
		/** Absent with the sacking option off. */
		board: board.optional(),
		/** What the user's players ask for (plan 17, R1 to R3); absent if nothing. */
		requests: z.array(openRequest).optional(),
		/**
		 * The user's players who have become residents this season, until their
		 * first series (plan 52, #2047); absent if nobody.
		 */
		residents: z
			.array(z.strictObject({ player: playerId, handle: z.string() }))
			.optional(),
		/**
		 * The user's players whose contract got one more season by itself, until
		 * the user's first series (#1886); absent if nobody.
		 */
		extended: z
			.array(openRequest.pick({ player: true, handle: true }))
			.optional(),
		/** The user's series waits or is in play: they cannot change club (C3). */
		seriesPending: z.literal(true).optional(),
		/** A career saved before the option can turn it on, once (I6). */
		canEnableSacking: z.literal(true).optional(),
		/** The manager's reputation, from 0 to 10,000, and what it is made of (R1). */
		reputation,
		/**
		 * Set once the board sacked the user (plan 14 §6, D8): they have no club
		 * to play with until they take an offer (#1101).
		 */
		sacked: z
			.strictObject({
				season: z.int(),
				reason: z.enum(["grave", "repeated"]),
			})
			.optional(),
		/** Set once the career is over and read-only (plan 14 §6, W3). */
		ended: careerEnd.optional(),
	}),
	/** The offers still open, in the order they came (plan 14 §6, O9 and O14). */
	offers: z.array(
		z.strictObject({
			offerId,
			team: teamId,
			/** The last season day to answer it. */
			until: z.int(),
			kind: offerKind,
			/** The club's league, and its place there by strength. */
			competition: competitionId,
			leagueRank: z.int().min(1),
			leagueSize: z.int().min(1),
			region: z.string(),
			/** The club's working language: its region's. */
			language: z.string(),
			/** The user communicates worse there until they learn it. */
			languagePenalty: z.boolean(),
			/** What its board thinks of the manager it has (plan 52, M5). */
			board: board.optional(),
			/** It has no manager: it has just sacked them. */
			managerSacked: z.literal(true).optional(),
			/** What its decisions left for next season, for whoever takes it (plan 55, K6). */
			owed: z.array(seasonAdjustment).min(1).exactOptional(),
		}),
	),
	/** Won by the user's team first, then by the rival, in the season `year`. */
	headToHead: z.strictObject({
		year: z.int(),
		series: z.tuple([count, count]),
		games: z.tuple([count, count]),
	}),
	/** Wins and losses in every season, one row per player and champion. */
	playerRecords: z.array(
		z.strictObject({
			player: teamId,
			champion: teamId,
			won: count,
			lost: count,
		}),
	),
	trajectory: z.strictObject({
		stints: z.array(
			z.strictObject({
				year: z.int(),
				team: teamId,
				/**
				 * Season day the manager arrived, below 0 before 1 January, or `null`
				 * if the season opened with them at the club.
				 */
				from: z.int().nullable(),
				/** The day they left or were sacked, `null` while it lasts. */
				to: z.int().nullable(),
				results: z.array(
					z.strictObject({
						competition: teamId,
						stage: teamId,
						rank: z.int().min(1),
					}),
				),
				/** `null` for an AI manager: its verdicts are not kept (plan 52, K6). */
				objectives: z.strictObject({ met: count, missed: count }).nullable(),
				trophies: z.array(teamId),
				/** Why, when it was the board that ended the stretch, on its day `to`. */
				sacked: z.strictObject({ reason: z.string() }).nullable(),
			}),
		),
	}),
	/** Who manages a club (plan 52, V1), and since which season. */
	manager: z.discriminatedUnion("kind", [
		z.strictObject({
			kind: z.literal("user"),
			since: z.int(),
			reputation,
			/** Absent with the sacking option off. */
			board: board.optional(),
		}),
		aiManager
			.pick({
				id: true,
				nick: true,
				nationality: true,
				profile: true,
				team: true,
				since: true,
			})
			.extend({
				kind: z.literal("ai"),
				reputation,
				/** Absent without a club or with the sacking option off. */
				board: board.optional(),
			}),
	]),
	/**
	 * The sackings and takeovers Inicio tells (plan 52, V3), one per club, the
	 * latest first.
	 */
	managerNews: z.array(
		z.strictObject({
			team: teamId,
			/** A club the user has managed. */
			former: z.boolean(),
			sacked: managerName.nullable(),
			/** `null` while the club has no manager. */
			hired: managerName.nullable(),
		}),
	),
	/**
	 * The monthly copies of an open career (plan 28, B1; #1367): whether one
	 * is being written, and why the last one failed, if it did.
	 */
	copyStatus: z.strictObject({
		copying: z.boolean(),
		failed: z.enum(["disk-full", "read-only", "disk-error"]).nullable(),
	}),
	teams: z.strictObject({
		/** The year the career's first season plays, which names a new career. */
		year: z.int(),
		/** The leagues with teams, in the order of the content's formats. */
		leagues: z.array(
			z.strictObject({
				id: competitionId,
				/** By rank in the league, the best first. */
				teams: z.array(
					z.strictObject({
						id: teamId,
						name: z.string(),
						short: teamId.optional(),
						leagueRank: z.int().min(1),
						leagueSize: z.int().min(1),
						objectives: z.array(boardObjective),
						/** Its place in the first world ranking. */
						worldPlace: z.int().min(1),
						/** Who plays, in role order, and the rest of the squad. */
						starters: z.array(clubPlayer),
						substitutes: z.array(clubPlayer),
						/** Whoever holds a post, in post order: open ones are not listed. */
						staff: z.array(clubStaff),
						/** What it can spend on the first day. */
						money: z.strictObject({
							transfers: money,
							wages: careerFinances.shape.wages,
							wageLimit: careerFinances.shape.wageLimit,
							estimated: z.strictObject({
								wages: z.boolean(),
								cap: z.boolean(),
							}),
						}),
					}),
				),
			}),
		),
	}),
};
export type CareerOverview = z.infer<typeof careerViews.overview>;
export type CareerOffers = z.infer<typeof careerViews.offers>;
export type CareerHeadToHead = z.infer<typeof careerViews.headToHead>;
export type CareerPlayerRecords = z.infer<typeof careerViews.playerRecords>;
export type CareerTrajectory = z.infer<typeof careerViews.trajectory>;
export type CareerManager = z.infer<typeof careerViews.manager>;
export type CareerManagerNews = z.infer<typeof careerViews.managerNews>;
export type CareerTeams = z.infer<typeof careerViews.teams>;
export type CareerCopyStatus = z.infer<typeof careerViews.copyStatus>;
