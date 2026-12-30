import { z } from "zod";
import { competitionCommands, competitionQueries } from "../competition/index";
import { contentSet } from "../draft/index";
import { defineCommands, defineQueries } from "../envelope";
import { staffId, staffPost } from "../staff";
import { careerStatsQueries } from "../stats-views";
import { dilemmaCommands } from "./dilemmas";
import { mailCursor } from "./mail";
import { aiManager } from "./managers";
import { marketCommands } from "./market";
import { marketLogQueries } from "./market-log-views";
import { marketQueries } from "./market-views";
import { newsWeek } from "./news";
import { careerId, competitionId, offerId, teamId, uint32 } from "./schemas";
import { searchCommands } from "./search";
import { soloqParams } from "./soloq";

export * from "./club-decision";
export * from "./club-fans";
export * from "./dilemmas";
export * from "./director";
export * from "./facts";
export * from "./finances";
export * from "./mail";
export * from "./managers";
export * from "./market";
export * from "./market-log-views";
export * from "./market-views";
export * from "./news";
export * from "./ranking";
export {
	type BoardObjective,
	boardObjective,
	careerId,
	type ObjectiveChange,
	teamId,
	type VerdictGrade,
} from "./schemas";
export * from "./search";
export * from "./soloq";
export * from "./views";

// Catalog of the career module (plan 13, P1): one state and one position that
// compose the season. The season's kinds and the draft flow keep their own
// schemas, so the competition hub and the draft screens work unchanged.

// A career creates its own season: it neither starts another one nor a tournament.
const {
	"season.create": _season,
	"tournament.create": _tournament,
	...seasonCommands
} = competitionCommands.kinds;

export const careerCommands = defineCommands({
	/**
	 * Starts the career with `team`: copies the content set and creates the
	 * season of its real formats, with `team` as the user's (plan 13, C1).
	 */
	"career.create": z.strictObject({
		team: teamId,
		content: contentSet.default("real"),
		/** Root seed of the career's RNG (plan 05). */
		seed: uint32,
		/**
		 * Whether the board can sack the user (plan 14 §6, D1). It is fixed
		 * for the career, and on unless the user turns it off.
		 */
		sacking: z.boolean().default(true),
	}),
	/**
	 * Turns the sacking option on in a career saved before it existed, once
	 * (plan 14 §6, D11 and I6). No command turns it off.
	 */
	"career.enableSacking": z.strictObject({}),
	/**
	 * After the final stop, opens the next year's preseason: its season with
	 * the career's formats and teams, and the board's objectives (#1429).
	 */
	"career.nextSeason": z.strictObject({}),
	/**
	 * Takes an open offer (plan 14 §6, C1): the career goes on with its club,
	 * also in the middle of a season, and the other offers lapse.
	 */
	"career.acceptOffer": z.strictObject({ offerId }),
	/** Turns an open offer down (plan 14 §6, C5). */
	"career.declineOffer": z.strictObject({ offerId }),
	/**
	 * Puts `person` of the user's staff in `post`, out of the one they held,
	 * or empties it with `null` (plan 29, P1–P4). With `swap`, the holder it
	 * displaces takes the post `person` left.
	 */
	"staff.assign": z.strictObject({
		team: teamId,
		post: staffPost,
		person: staffId.nullable(),
		swap: z.boolean().default(false),
	}),
	/**
	 * Asks the board for more transfer budget (plan 30, A1): once per season,
	 * before its first day is played.
	 */
	"finance.askMore": z.strictObject({}),
	...dilemmaCommands,
	...marketCommands,
	...searchCommands,
	...seasonCommands,
	/**
	 * As in any season, and also the market's days without series, which before
	 * 1 January are below 0 (plan 17, W6 and W7).
	 */
	"season.playDay": seasonCommands["season.playDay"].extend({
		day: z.int().min(-366).max(1000),
	}),
});

// Queries that only make sense outside a career.
const {
	"season.exhibition": _exhibition,
	"tournament.preset": _preset,
	"tournament.check": _check,
	...seasonQueries
} = competitionQueries.kinds;

/** The name of a career, as the player types it and as its file keeps it. */
export const careerName = z.string().trim().min(1).max(60);

/**
 * What a career session takes: the core's commands plus `career.load`, which
 * the host answers by reading the career's file (plan 13, P9), and the name
 * and ironman of `career.create`.
 */
export const careerSessionCommands = defineCommands({
	...careerCommands.kinds,
	/**
	 * The core's `career.create` plus what the career manager shows, which the
	 * host keeps in the file's `meta` and the core never sees (plan 28, N2).
	 */
	"career.create": careerCommands.kinds["career.create"].extend({
		name: careerName,
		ironman: z.boolean(),
	}),
	/** Reopens the saved career `id` in a session that has none. */
	"career.load": z.strictObject({ id: careerId }),
});

export const careerQueries = defineQueries({
	...seasonQueries,
	/** The career's home: date, next series, objectives and latest series (I1). */
	"career.overview": z.strictObject({}),
	/** The offers of other clubs still open (plan 14 §6, O9). */
	"career.offers": z.strictObject({}),
	/** What waits for the user's answer, by deadline (plan 56). */
	"career.waitingMail": z.strictObject({}),
	/** The decision the user is asked for, if any (plan 55). */
	"career.dilemma": z.strictObject({}),
	/** The promises and bets not yet settled, and how each one goes (plan 55). */
	"career.promises": z.strictObject({}),
	/** The board's two limits of the season and the request for more (plan 30). */
	"career.finances": z.strictObject({}),
	/** The fans of `team` in its league and why they moved (plan 30, U1). */
	"career.clubFans": z.strictObject({ team: teamId }),
	"career.soloq": soloqParams,
	...marketQueries,
	"market.searches": z.strictObject({}),
	/** Who manages `team`, or the AI manager of an id (plan 52, V1). */
	"career.manager": z.union([
		z.strictObject({ team: teamId }),
		z.strictObject({ manager: aiManager.shape.id }),
	]),
	/**
	 * The clubs of the top leagues of a content set as a new career has them:
	 * squad, staff, money and what their board asks. It needs no career (E1).
	 */
	"career.teams": z.strictObject({ content: contentSet.default("real") }),
});

/**
 * The core's queries plus what the host answers from the career's file,
 * which the core never sees (plan 13, #731).
 */
export const careerSessionQueries = defineQueries({
	...careerQueries.kinds,
	/** The season's series and games of the user's team against `opponent` (S1). */
	"career.headToHead": z.strictObject({ opponent: teamId }),
	/** The career record of each of `players` with each champion they played (#764). */
	"career.playerRecords": z.strictObject({
		players: z.array(teamId).max(10),
	}),
	/** What `player` won before the career and in it (plan 27, R1 to R3). */
	"career.playerHonours": z.strictObject({ player: teamId }),
	/** Every split won since the first real year, in short (plan 27, §3.5). */
	"career.titles": z.strictObject({}),
	/** The splits of `year` in full; `unknown-year` if nothing is known (H1). */
	"career.history": z.strictObject({ year: z.int().positive() }),
	/**
	 * `player` year by year (H2). Without a career, only what the real ones won
	 * by the `content` set (H7).
	 */
	"career.playerCareer": z.strictObject({
		player: teamId,
		content: contentSet.default("real"),
	}),
	/** `team` year by year: places, titles, coaches and squads (H3). */
	"career.teamHistory": z.strictObject({ team: teamId }),
	/**
	 * The clubs, results, titles and sackings of the user (plan 14 §6, Y1), or
	 * of the AI manager `manager` (plan 52, V1).
	 */
	"career.trajectory": z.strictObject({
		manager: aiManager.shape.id.optional(),
	}),
	/** The sackings and takeovers that Inicio tells (plan 52, V3). */
	"career.managerNews": z.strictObject({}),
	/** The news of a week that is over, the last one by default (plan 22). */
	"career.news": z.strictObject({ at: newsWeek.optional() }),
	/** The mail to read, from the newest or after `before` (plan 56). */
	"career.keptMail": z.strictObject({ before: mailCursor.optional() }),
	/** How much each week of a season told, the one in play by default. */
	"career.newsSeason": z.strictObject({ year: z.int().optional() }),
	/** World places, optionally filtered before taking the leaders and the user's club. */
	"career.ranking": z.strictObject({
		region: competitionId.optional(),
		limit: z.int().positive().optional(),
	}),
	"career.homeRanking": z.strictObject({
		limit: z.int().positive(),
		rival: teamId.optional(),
	}),
	"career.teamRanking": z.strictObject({ team: teamId }),
	/** Whether a monthly copy is being written and why the last one failed (#1367). */
	"career.copyStatus": z.strictObject({}),
	/** Pro stats of a season or the previous real one (plan 42, E6). */
	...careerStatsQueries,
	/** The user's negotiations over and every move, in this window (plan 17). */
	...marketLogQueries,
});
