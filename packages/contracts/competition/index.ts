import { z } from "zod";
import { draftCommandSchemas, draftQuerySchemas } from "../draft/index";
import { defineCommands, defineQueries, position } from "../envelope";
import type { CoreError } from "../errors";
import { defineFacts } from "../facts";
import {
	type Competition,
	competitionCriterion,
	competitionSchema,
	drawKind,
	drawnRule,
	seriesId,
	stageId,
} from "./format";
import { tournamentCreate, tournamentPreset } from "./tournament";

export * from "./format";
export * from "./tournament";
export * from "./views";

// Catalog of plan 12: formats, seasons and competition facts.

const id = z.string().min(1).max(64);
const teamId = id;
const uint32 = z
	.int()
	.min(0)
	.max(2 ** 32 - 1);
const pair = <T extends z.ZodType>(item: T) => z.tuple([item, item]);

/**
 * Checks a custom format on its own. The path is relative to the
 * competition, so the UI can point at the field.
 */
export const validateFormat = (
	raw: unknown,
): { ok: true; competition: Competition } | { ok: false; error: CoreError } => {
	const result = competitionSchema.safeParse(raw);
	if (result.success) return { ok: true, competition: result.data };
	const path = result.error.issues[0]?.path.join(".") ?? "";
	return { ok: false, error: { code: "invalid-format", params: { path } } };
};

const team = z.strictObject({
	id: teamId,
	/** League the team plays in. */
	competition: id,
	region: id,
	/** Global seed, 1 is the strongest. */
	rank: z.int().min(1),
});

const seasonBody = {
	year: z.int().min(1970).max(9999),
	/** Root seed of the competition's RNG (plan 05). */
	seed: uint32,
	competitions: z.array(competitionSchema).min(1).max(16),
	teams: z.array(team).max(256),
	/** The team the user manages: its series wait for the user (plan 31, Q7). */
	humanTeam: teamId.optional(),
};

/**
 * The draft commands that follow `series.start`, with the same schemas: the
 * user's series is played with the quick-draft flow and recorded in the
 * calendar (plan 31, Q8; plan 13, E4).
 */
const { "series.start": _start, ...humanSeriesCommands } = draftCommandSchemas;
export const HUMAN_SERIES_COMMANDS = Object.keys(humanSeriesCommands);

export const competitionCommands = defineCommands({
	"season.create": z.strictObject(seasonBody),
	/**
	 * Plays every series scheduled for the given day, counted from the season
	 * start, except the one of `humanTeam`, which is announced as pending.
	 */
	"season.playDay": z.strictObject({
		day: z.int().min(0).max(1000),
		/**
		 * Plays at most this many series; call again with the same day until it
		 * closes. Without it the whole day is played at once.
		 */
		maxSeries: z.int().min(1).max(100).optional(),
	}),
	/** Starts the pending series of `humanTeam`, by the id the schedule gives it. */
	"season.playSeries": z.strictObject({
		series: seriesId,
		/** The timer setting of the app; the AI series never use it. */
		timer: z.boolean().default(false),
	}),
	/**
	 * Plays the pending series of `humanTeam` as an AI series, with the coach
	 * of each team, and records it (plan 32, E5).
	 */
	"season.simulateSeries": z.strictObject({ series: seriesId }),
	/** Starts a tournament: a season of one competition with fixed teams (plan 31). */
	"tournament.create": tournamentCreate,
	...humanSeriesCommands,
});

const competitionRef = z.strictObject({ competition: id });
const playedSeries = { series: seriesId, season: z.int().optional() };
export const competitionQueries = defineQueries({
	"competition.standings": z.strictObject({ competition: id, stage: stageId }),
	/** Where the places of a stage lead, also before it knows its teams. */
	"competition.destinations": z.strictObject({
		competition: id,
		stage: stageId,
	}),
	/** Whether a team is in the places that go on in its split (#2232). */
	"competition.race": z.strictObject({
		competition: id,
		stage: stageId,
		team: teamId,
	}),
	/** The stages a team still has to play in, as far as results tell (#2241). */
	"competition.ahead": z.strictObject({ team: teamId }),
	"competition.bracket": z.strictObject({ competition: id, stage: stageId }),
	/** The draw of a stage as a ceremony, step by step (plan 33). */
	"competition.draw": z.strictObject({ competition: id, stage: stageId }),
	"competition.schedule": z.strictObject({
		competition: id.optional(),
		team: teamId.optional(),
		fromDay: z.int().min(0).optional(),
		toDay: z.int().min(0).optional(),
	}),
	"competition.qualified": competitionRef,
	/**
	 * Games won and lost by each champion, and by each player with each
	 * champion, in the competition of `series` before it (#763): the same split
	 * of a league, or the whole international.
	 */
	"competition.pickRecords": z.strictObject({ series: seriesId }),
	/** Every competition with its stages and state, and the day to play next. */
	"season.overview": z.strictObject({}),
	/**
	 * The `season.create` body, without its seed, of the exhibition season that
	 * «Competición» plays before a career exists (plan 31, decision 1).
	 */
	"season.exhibition": z.strictObject({
		content: z.enum(["fictional", "real"]).optional(),
	}),
	/** The season of one team: roster, series, form, streak and statistics. */
	"team.profile": z.strictObject({ team: teamId }),
	/** The slots of a preset, each one filled with the best seed of its league. */
	"tournament.preset": z.strictObject({ preset: tournamentPreset }),
	/** The error `tournament.create` would answer, or `null`; it creates nothing. */
	"tournament.check": tournamentCreate,
	/**
	 * The summary and a game of a played series of the season, by the id that
	 * `competition.schedule` gives it (plan 13, E5). A career also opens those of
	 * its closed seasons, which repeat the ids, by the year `season` (#1595).
	 */
	"season.seriesSummary": z.strictObject(playedSeries),
	"season.matchView": z.strictObject({ ...playedSeries, game: position }),
	/**
	 * The user's series in play and its facts from `series.started` on, or
	 * `null`: a reopened career goes on with its draft (plan 14, S2).
	 */
	"season.seriesInPlay": z.strictObject({}),
	// The user's series in play, read with the draft flow's queries.
	"draft.view": draftQuerySchemas["draft.view"],
	"draft.advice": draftQuerySchemas["draft.advice"],
	"match.preview": draftQuerySchemas["match.preview"],
	"match.plan": draftQuerySchemas["match.plan"],
	"match.view": draftQuerySchemas["match.view"],
	"series.summary": draftQuerySchemas["series.summary"],
	// The content the season's screens show, as the quick draft offers it.
	"draft.champion": draftQuerySchemas["draft.champion"],
	"series.options": draftQuerySchemas["series.options"],
	"content.database": draftQuerySchemas["content.database"],
});

const count = z.int().min(0);

/** Why a team sits where it does: the criterion that split it from the tied ones. */
const explanation = z.strictObject({
	criterion: z.union([competitionCriterion, z.literal("none")]),
	tied: z.array(teamId),
	values: z.record(teamId, z.int()),
});

const factCatalog = defineFacts({
	/** Copies the formats, so later content updates never change this season (P4). */
	"season.created": {
		...seasonBody,
		contentVersion: z.string().min(1).max(64),
	},
	"competition.seriesRecorded": {
		competition: id,
		stage: id,
		day: count,
		round: count,
		/** `score` follows the order of `teams`. */
		teams: pair(teamId),
		score: pair(count),
		winner: teamId,
		tiebreaker: z.boolean(),
	},
	/** The user's series of a day is ready to play; `series` is its schedule id. */
	"competition.seriesPending": {
		competition: id,
		stage: id,
		day: count,
		round: count,
		series: seriesId,
		teams: pair(teamId),
	},
	"competition.stageFinished": {
		competition: id,
		stage: id,
		standings: z.array(
			z.strictObject({
				team: teamId,
				rank: z.int().min(1),
				seriesWins: count,
				seriesLosses: count,
				gameWins: count,
				gameLosses: count,
				explanation,
			}),
		),
	},
	"competition.qualified": {
		from: id,
		to: id,
		team: teamId,
		rule: z.enum(["stageWinner", "standing", "points"]),
		/** `champion`: the extra place its title in an earlier event kept for it. */
		via: z.enum(["direct", "cascade", "champion"]),
	},
	/** A bracket or group draw, before the first series of its stage (plan 12 §6). */
	"competition.drawn": {
		competition: id,
		stage: id,
		kind: drawKind.optional(),
		/** Teams from the best seed down, with their 1-based tier (or pot). */
		tiers: z.array(z.strictObject({ team: teamId, tier: z.int().min(1) })),
		/** First-round series in bracket order, better seed first. */
		pairs: z.array(pair(teamId)),
		/** Constraints the draw had to break, in their order. */
		relaxed: z.array(drawnRule),
	},
	"competition.paired": {
		competition: id,
		stage: id,
		round: count,
		pairs: z.array(pair(teamId)),
		/** Constraints relaxed to find a pairing, in order. */
		relaxed: z.array(z.enum(["region", "rematch"])),
	},
});

export const competitionFacts = {
	schema: factCatalog.schema
		.refine(
			(fact) =>
				fact.type !== "competition.seriesRecorded" ||
				(fact.teams[0] !== fact.teams[1] && fact.teams.includes(fact.winner)),
			{ error: "the winner must be one of two distinct teams" },
		)
		.refine(
			(fact) =>
				(fact.type !== "competition.paired" &&
					fact.type !== "competition.drawn") ||
				fact.pairs.every(([a, b]) => a !== b),
			{ error: "a team cannot face itself" },
		),
};
