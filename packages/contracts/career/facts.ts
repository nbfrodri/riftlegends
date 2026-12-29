import { z } from "zod";
import { contentSet } from "../draft/index";
import { PLAYER_ATTRIBUTES } from "../draft/player-attributes";
import { defineFacts } from "../facts";
import { money, signedContract } from "../finance";
import { playerId } from "../ids";
import { metaPatchedFact } from "../meta/patch";
import {
	STAFF_YEAR_ATTRIBUTES,
	staffId,
	staffPositions,
	staffPost,
	staffRole,
} from "../staff";
import { dilemmaFacts } from "./dilemmas";
import { aiManager } from "./managers";
import {
	boardObjective,
	careerEnd,
	careerId,
	competitionId,
	objectiveChange,
	offerId,
	offerKind,
	teamId,
	uint32,
	version,
} from "./schemas";
import { searchFacts, validSearchDays } from "./search";

// The facts of a career (plan 13, plan 14).

/**
 * A transfer with a null source or destination is a signing or release. The
 * end of a contract names a `player` or, for the staff, a `staff` (plan 29).
 */
export const PLAYER_MOVE_FACTS = [
	"market.transferred",
	"contract.expired",
	"contract.released",
	"players.retired",
] as const;

const rating = z.int().min(0).max(100);

const factCatalog = defineFacts({
	/** The versions the career starts with (plan 13, C1). */
	"career.created": {
		/** The id the host gave the career, which names its file. */
		id: careerId,
		team: teamId,
		content: contentSet,
		seed: uint32,
		/** Absent in the careers created before the option (plan 14 §6). */
		sacking: z.boolean().optional(),
		/** Version of the app that created the career. */
		gameVersion: z.string().min(1).max(64),
		contentVersion: uint32,
		simVersion: version,
		/** Version of the career's tables (`packages/persistence`). */
		schemaVersion: version,
	},
	/**
	 * The board sacks the user once, in the block of the decisive verdict (D7).
	 */
	"career.sacked": {
		season: z.int(),
		reason: z.enum(["grave", "repeated"]),
	},
	/**
	 * A sacked user waits for offers from season day `day` until the season of
	 * the year `until` starts (plan 14 §6, W1).
	 */
	"career.waitingStarted": { day: z.int().min(0), until: z.int() },
	/**
	 * The career rests on a day without series: the one its season opens on or
	 * one of the market, before 1 January below 0 (plan 17, W6 and W7).
	 */
	"career.dayReached": { day: z.int() },
	/**
	 * The players a year older as the season opens, once a year (plan 16, §5):
	 * only whoever has an attribute that changed.
	 */
	"players.developed": {
		players: z
			.array(
				z.strictObject({
					player: playerId,
					/** His age in the season that opens. */
					age: z.int().min(0),
					/** Nobody knows when he was born: the median of his role. */
					estimated: z.literal(true).optional(),
					level: rating,
					/**
					 * Each new value and, in hundredths of a point, what his age, his
					 * work ethic, the ceiling and his training brought to the year.
					 */
					attributes: z.partialRecord(
						z.enum(PLAYER_ATTRIBUTES),
						z.tuple([rating, z.int(), z.int(), z.int(), z.int()]),
					),
				}),
			)
			.min(1),
	},
	/** One row per person whose ratings or known role changed (plan 29, §5). */
	"staff.developed": {
		staff: z
			.array(
				z.strictObject({
					person: staffId,
					age: z.int().min(0).optional(),
					estimated: z.literal(true).optional(),
					knownRole: staffRole.optional(),
					/** New value, change from age, change from the club's season. */
					attributes: z.partialRecord(
						z.enum(STAFF_YEAR_ATTRIBUTES),
						z.tuple([rating, z.int().min(-2).max(3), rating]),
					),
				}),
			)
			.min(1),
	},
	/** The user had no club when the season started (plan 14 §6, W3). */
	"career.ended": { reason: careerEnd },
	/**
	 * An AI manager lost its club: sacked, or replaced by the user (plan 52,
	 * §4.5). One that retires had none, so it names no `team`.
	 */
	"career.managerLeft": {
		team: teamId.optional(),
		manager: aiManager.shape.id,
		reason: z.enum(["sacked", "replaced", "retired"]),
	},
	/** An AI manager, new or from the pool, takes a club without one. */
	"career.managerHired": { team: teamId, manager: aiManager.shape.id },
	/**
	 * An AI club's next bad season sacks its manager (plan 52, M2), which was
	 * not so before: nothing else tells the day it came to it (plan 22, N1).
	 */
	"career.managerInDanger": {
		team: teamId,
		manager: aiManager.shape.id,
		/** What its board trusts them that day, from 0 to 10,000. */
		trust: z.int().min(0).max(10_000),
		/** Whether missing its next objective alone sacks them, that day. */
		nextMissSacks: z.boolean(),
	},
	/**
	 * Who became a star, or a legend for good, with what he won in the season
	 * that closes, and the club he played most for in it (plan 22, N1). Told as
	 * the next one opens: his level moves the popularity later.
	 */
	"career.playersAcclaimed": {
		players: z
			.array(
				z.strictObject({
					player: playerId,
					team: teamId,
					level: z.enum(["star", "legend"]),
				}),
			)
			.min(1),
	},
	/** A club let its manager go: it can offer the user the bench (plan 14 §6, O12). */
	"career.vacancyOpened": { team: teamId },
	/** A club offers the user its bench (plan 14 §6, O9). */
	"career.offerReceived": {
		offerId,
		team: teamId,
		/** The day it lapses, counted from the season start. */
		expires: z.int().min(0),
		kind: offerKind,
	},
	/**
	 * An offer leaves the list without an answer (plan 14 §6, O11 and C1): it
	 * lapsed on its day, its season closed or the user took another one.
	 */
	"career.offerExpired": { offerId },
	/** The user turned an offer down (plan 14 §6, C5). */
	"career.offerDeclined": { offerId },
	/**
	 * The user took an offer (plan 14 §6, C1): `to` is the career's club from
	 * now on, also in the middle of a season, and `from` goes to the AI.
	 */
	"career.offerAccepted": { offerId, from: teamId, to: teamId },
	/**
	 * The manager changed the positions of the user's team (plan 29, P1 and
	 * P7): who went to `post`, or nobody, and the positions around it.
	 */
	"staff.assigned": {
		/** Absent in careers saved before it: the day of the last series. */
		day: z.int().exactOptional(),
		team: teamId,
		post: staffPost,
		person: staffId.nullable(),
		before: staffPositions,
		after: staffPositions,
	},
	/**
	 * A team without a head coach moved `person` to it as its AI does (plan 29,
	 * P8): at the career's start, the user's team too, and later any AI club
	 * whose head coach leaves.
	 */
	"staff.promoted": {
		/** Absent at the career's start, which is the first day. */
		day: z.int().exactOptional(),
		team: teamId,
		person: staffId,
		from: staffPost,
	},
	/**
	 * `person` joins `to` to hold `post`, from a club that got `fee` for them
	 * or from none (plan 29, hiring). Who holds each post is only told by
	 * `staff.assigned` and `staff.promoted`.
	 */
	"staff.signed": {
		/** The market also moves between two days with series. */
		day: z.int().exactOptional(),
		person: staffId,
		from: teamId.nullable(),
		to: teamId,
		post: staffPost,
		fee: money,
		contract: signedContract,
	},
	/** The user turned the sacking option on (plan 14 §6, I6). */
	"career.sackingEnabled": {},
	/**
	 * The career saved with other rules goes on with this app's (plan 13,
	 * P8): its earlier facts stay as they were played.
	 */
	"career.upgraded": {
		fromSimVersion: version,
		simVersion: version,
		/** Version of the app that loaded it. */
		gameVersion: z.string().min(1).max(64),
	},
	/** A patch moved the true power of the champions (plan 18). */
	"meta.patched": metaPatchedFact,
	/**
	 * The board's objectives for the season, from the team's rank among the
	 * teams of its league (plan 14, O1).
	 */
	"career.objectivesSet": {
		leagueRank: z.int().min(1),
		leagueSize: z.int().min(1),
		objectives: z.array(boardObjective).max(16),
	},
	/**
	 * A decision of a club changed an objective not yet resolved (plan 55, B1).
	 * Its verdict and what missing it costs are those of any other.
	 */
	"career.objectiveChanged": objectiveChange.shape,
	...dilemmaFacts,
	...searchFacts,
	/**
	 * The verdict on one objective (plan 14, O3 and O4): the place the team
	 * finished its split in, or the international it qualified for.
	 */
	"career.objectiveResolved": {
		objective: z.string().min(1).max(64),
		met: z.boolean(),
		placement: z.int().min(1).optional(),
		qualified: competitionId.nullable().optional(),
	},
});

export const careerFacts = {
	schema: factCatalog.schema
		.refine((fact) => fact.type !== "search.started" || validSearchDays(fact), {
			error: "a search lasts five to fourteen days",
		})
		.refine(
			(fact) =>
				fact.type !== "career.objectivesSet" ||
				fact.leagueRank <= fact.leagueSize,
			{ error: "the rank must be within the league" },
		)
		.refine(
			(fact) =>
				fact.type !== "career.managerLeft" ||
				(fact.team === undefined) === (fact.reason === "retired"),
			{ error: "only a manager that retires leaves no club" },
		)
		.refine(
			(fact) =>
				fact.type !== "dilemma.settled" ||
				(fact.reason === undefined) === (fact.outcome !== "void"),
			{ error: "only what comes to nothing says why" },
		),
};
