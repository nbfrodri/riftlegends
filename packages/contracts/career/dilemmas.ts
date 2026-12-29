import { z } from "zod";
import { ROLES } from "../roles";
import { dilemmaId, objectiveTarget, teamId } from "./schemas";

// The decisions the manager is asked for (plan 55): what each option gives and
// takes, with the figures of the day it opened. No text goes in them (X1).

const share = z.int().min(-10_000).max(10_000);
export const situation = z.string().min(1).max(64);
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

/** Whom a promise is about. */
const person = z.string().min(1).max(64);

/** What was promised or bet. */
export const dilemmaPledge = z.union([
	z.strictObject({ kind: z.literal("place"), target: objectiveTarget }),
	z.strictObject({
		kind: z.enum([
			"noSignings",
			"signStarter",
			"wagesUnderCap",
			"offerRenewal",
		]),
	}),
	z.strictObject({
		kind: z.literal("bet"),
		on: z.enum(["qualify", "final", "nextSeries"]),
		odds: z.int().min(0).max(10_000),
	}),
]);
export type DilemmaPledge = z.infer<typeof dilemmaPledge>;

/** What an option leaves pending: a promise or a bet, and both its ends. */
const pending = z.strictObject({
	on: dilemmaPledge,
	kept: z.array(effect),
	broken: z.array(effect),
});

const option = z.strictObject({
	id: optionId,
	effects: z.array(effect),
	later: pending.exactOptional(),
});
const options = z.array(option).min(2).max(3);
export type DilemmaOption = z.infer<typeof option>;
export type DilemmaEffect = z.infer<typeof effect>;

/** What its text tells, as it was when it opened: it never changes. */
const figures = z.union([
	/** The place reached in a split, and the one the board asked for. */
	z.strictObject({ place: z.int().min(1), asked: objectiveTarget }),
	/** What the contracts cost this season and what they can, in dollars. */
	z.strictObject({ wages: z.int().min(0), wageCap: z.int().min(0) }),
]);

/** How what an answer left pending ends; `void`, in nothing. */
export const dilemmaOutcome = z.enum(["kept", "broken", "won", "lost", "void"]);

/** What the state and the facts tell of a question. */
const question = {
	id: dilemmaId,
	situation,
	about,
	text,
	figures: figures.exactOptional(),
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
	 * answer, or what the answer had left pending. It names all its news tell,
	 * which are read without the facts of other weeks.
	 */
	"dilemma.settled": {
		id: dilemmaId,
		situation,
		/** The club it was a decision of. */
		team: teamId,
		/** What had been promised or bet; without it, nobody had answered. */
		on: dilemmaPledge.exactOptional(),
		person: person.exactOptional(),
		outcome: dilemmaOutcome,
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
export const dilemmaAbout = {
	...{ situation, asker, text, about },
	figures: figures.exactOptional(),
};
/** What they chose of it, as it was offered; `null` if nothing. */
export const dilemmaChoice = option.nullable();

/** What `career.dilemma` answers. */
export const openDilemma = z.strictObject({
	...question,
	team: teamId,
	asker,
	/** `nextSeries` too once the first of the two of `secondSeries` starts. */
	until: z.enum(["secondSeries", "windowClose", "nextSeries"]),
	/** The last season day to answer it; `null` while no date is known. */
	day: z.int().nullable(),
	options: z.array(
		option.extend({
			/** Why it can no longer be chosen (R5). */
			blocked: z
				.enum(["transfers", "leagueCap", "objective", "window", "rounds"])
				.exactOptional(),
			/**
			 * What missing the objective it changes can do, if it says so before
			 * it is chosen (B3): it counts as a missed one, it also takes
			 * trust, or it can be the sacking.
			 */
			miss: z.enum(["counts", "trust", "sacking"]).exactOptional(),
			/** The last season day of the window that its promise counts on. */
			closes: z.int().exactOptional(),
			/** How many offers it takes back that free agents still think about. */
			withdraws: z.int().min(1).exactOptional(),
		}),
	),
});
export type OpenDilemma = z.infer<typeof openDilemma>;
export type DilemmaFigures = z.infer<typeof figures>;

/** What `career.promises` tells of each promise or bet, the oldest first. */
export const openPromise = z.strictObject({
	dilemma: dilemmaId,
	situation,
	objective: objective.exactOptional(),
	person: person.exactOptional(),
	...pending.shape,
	/**
	 * The last day to keep it, in days of the season in play even if it is of
	 * the next one; `null` if it ends with a result.
	 */
	day: z.int().nullable(),
	/** What it has reached and what it has to, in dollars, if it is a figure. */
	progress: z.strictObject({ value: z.int(), goal: z.int() }).nullable(),
});
export type OpenPromise = z.infer<typeof openPromise>;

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
			person: person.exactOptional(),
			/** The last day of its window. */
			until: z.int().exactOptional(),
			/** The level of each starter as it was given. */
			bar: z.partialRecord(z.enum(ROLES), z.int()).exactOptional(),
			...pending.shape,
		}),
	),
	/** Those of this season and the last one, the oldest first. */
	past: z.array(
		z.strictObject({
			id: dilemmaId,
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
