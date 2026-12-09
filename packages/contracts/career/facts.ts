import { z } from "zod";
import { contentSet } from "../draft/index";
import { defineFacts } from "../facts";
import {
	boardObjective,
	careerId,
	competitionId,
	teamId,
	uint32,
	version,
} from "./schemas";

// The facts of a career (plan 13, plan 14).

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
	 * The board sacks the user (plan 14 §6, D7): in the block that resolves the
	 * last objective of `season`, and only once.
	 */
	"career.sacked": {
		season: z.int(),
		reason: z.enum(["grave", "repeated"]),
	},
	/** A club let its manager go: it can offer the user the bench (plan 14 §6, O12). */
	"career.vacancyOpened": { team: teamId },
	/** A club offers the user its bench (plan 14 §6, O9). */
	"career.offerReceived": {
		offerId: z.string().min(1).max(64),
		team: teamId,
		/** The day it lapses, counted from the season start. */
		expires: z.int().min(0),
		kind: z.enum(["preseason", "vacancy"]),
	},
	/** An offer lapsed on its day and leaves the list (plan 14 §6, O11). */
	"career.offerExpired": { offerId: z.string().min(1).max(64) },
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
	schema: factCatalog.schema.refine(
		(fact) =>
			fact.type !== "career.objectivesSet" ||
			fact.leagueRank <= fact.leagueSize,
		{ error: "the rank must be within the league" },
	),
};
