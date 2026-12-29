import { z } from "zod";
import { dilemmaId, objectiveTarget, teamId } from "./schemas";

// The decisions the manager is asked for (plan 55): what each option gives and
// takes, with the figures of the day it opened. No text goes in them (X1).

const share = z.int().min(-10_000).max(10_000);
const situation = z.string().min(1).max(64);
const optionId = z.string().min(1).max(64);
/** The objective of the split that its options change or stake. */
const objective = z.string().min(1).max(64);
/** Which of the three texts of its situation it is told with (X2). */
const text = z.int().min(0).max(2);
/** The people of the user's club it is about. */
const about = z.array(z.string().min(1).max(64)).max(16);

const effect = z.union([
	z.strictObject({
		kind: z.enum(["transfers", "wageCap"]),
		season: z.enum(["this", "next"]),
		/** In dollars, below zero when it costs. */
		amount: z.int(),
		/** Of the year's budget or of the wage cap, 100 to the percent. */
		share,
		until: z.literal("splitWindow").exactOptional(),
	}),
	z.strictObject({
		kind: z.literal("target"),
		target: objectiveTarget,
		harder: z.boolean(),
	}),
]);

/** What an option leaves pending: a promise or a bet, and both its ends. */
const pending = z.strictObject({
	on: z.union([
		z.strictObject({ kind: z.literal("place"), target: objectiveTarget }),
		z.strictObject({
			kind: z.enum(["noSignings", "signStarter", "wagesUnderCap"]),
		}),
		z.strictObject({
			kind: z.literal("bet"),
			on: z.enum(["qualify"]),
			odds: z.int().min(0).max(10_000),
		}),
	]),
	kept: z.array(effect),
	broken: z.array(effect),
});

const option = z.strictObject({
	id: optionId,
	effects: z.array(effect),
	later: pending.exactOptional(),
});
const options = z.array(option).min(2).max(3);

/** What the state and the facts tell of a question. */
const question = {
	id: dilemmaId,
	situation,
	about,
	text,
	objective: objective.exactOptional(),
	options,
};

export const dilemmaFacts = {
	/** The user is asked for a decision, on the season day `day`. */
	"dilemma.opened": { ...question, team: teamId, day: z.int() },
	/** What they chose; `null` if they said nothing or it lapsed (R2). */
	"dilemma.answered": { id: dilemmaId, option: optionId.nullable() },
	/**
	 * How it ended: the question itself, if whom it was about left before an
	 * answer, or what the answer had left pending.
	 */
	"dilemma.settled": {
		id: dilemmaId,
		outcome: z.enum(["kept", "broken", "won", "lost", "void"]),
		reason: z.enum(["personLeft", "clubLeft", "sacked"]).exactOptional(),
	},
};

export const dilemmaCommands = {
	/** Answers the open decision; `null` is «no comment» (plan 55, R2). */
	"dilemma.answer": z.strictObject({
		id: dilemmaId,
		option: optionId.nullable(),
	}),
};

/** Who asks, which is also where it is answered (plan 56). */
const asker = z.enum([
	"board",
	"sponsor",
	"staff",
	"player",
	"club",
	"press",
	"fans",
]);

/** What a message of the mail says of a decision. */
export const dilemmaAbout = { situation, asker, text, about };

/** What `career.dilemma` answers. */
export const openDilemma = z.strictObject({
	...question,
	team: teamId,
	asker,
	until: z.enum(["secondSeries", "windowClose"]),
	/** The last season day to answer it; `null` while no date is known. */
	day: z.int().nullable(),
	options: z.array(
		option.extend({
			/** Why it can no longer be chosen (R5). */
			blocked: z.enum(["transfers", "leagueCap", "objective"]).exactOptional(),
		}),
	),
});
export type OpenDilemma = z.infer<typeof openDilemma>;

const range = z.strictObject({ low: z.int(), high: z.int() });
const totals = z.strictObject({
	transfers: range,
	wageCap: range,
	target: range,
});

const event = { day: z.int(), about: about.exactOptional() };

/**
 * What a career keeps of its decisions (plan 55, §5). Every `day` here is on
 * a calendar that does not start over with the season.
 */
export const savedDilemmas = z.strictObject({
	open: z
		.strictObject({
			...question,
			/** Whether a series of the user's has started since. */
			begun: z.boolean(),
		})
		.nullable(),
	/** What happened in the last two weeks that a question can come from. */
	events: z.array(
		z.union([
			z.strictObject({
				...event,
				kind: z.literal("objectiveMet"),
				asked: z.strictObject({
					target: objectiveTarget,
					playoffs: z.int().min(0),
					teams: z.int().min(1),
				}),
				placement: z.int().min(1),
			}),
			z.strictObject({
				...event,
				kind: z.enum(["objectiveMissed", "preseason"]),
			}),
		]),
	),
	/** The promises and bets not yet settled. */
	promises: z.array(
		z.strictObject({
			dilemma: dilemmaId,
			situation,
			season: z.int(),
			objective: objective.exactOptional(),
			...pending.shape,
		}),
	),
	/** Those of this season and the last one, the oldest first. */
	past: z.array(
		z.strictObject({
			situation,
			family: z.enum([
				"press",
				"rumours",
				"fans",
				"board",
				"squad",
				"tournaments",
				"staff",
				"manager",
			]),
			pattern: z
				.enum(["bet", "goal", "fanTime", "money", "training"])
				.exactOptional(),
			season: z.int(),
			day: z.int(),
		}),
	),
	/** The last text told of each situation. */
	texts: z.record(situation, text),
	/** What the decisions of each club can still move (R4). */
	reserved: z.record(teamId, z.strictObject({ this: totals, next: totals })),
});
