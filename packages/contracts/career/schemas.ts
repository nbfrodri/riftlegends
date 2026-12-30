import { z } from "zod";
import { stageNameSchema } from "../competition/format";

// The ids of a career and the board's objectives, which its commands, views
// and facts share (plan 13, plan 14).

export const teamId = z.string().min(1).max(64);
/**
 * A career's id, which names its file: the host makes it and the renderer
 * only names it, so it can never be a path (plan 13, P9).
 */
export const careerId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
export const uint32 = z
	.int()
	.min(0)
	.max(2 ** 32 - 1);
export const version = z.int().min(1);

export const competitionId = z.string().min(1).max(64);

/**
 * An offer of a club (plan 14 §6, O9): `offer-<year>-<day>-<team>`, so it
 * holds a team id and a little more.
 */
export const offerId = z.string().min(1).max(128);
/** Drawn in the preseason, or by a club that just sacked its manager. */
export const offerKind = z.enum(["preseason", "vacancy"]);

/** Why a career is over: no club when a season starts (plan 14 §6, W3). */
export const careerEnd = z.enum(["unemployed"]);

/**
 * What the board asks of a split of the team's league (plan 14, O1): reach the
 * final, finish in the top 4 or the top 6, reach the playoffs or not finish last.
 */
const OBJECTIVE_TARGETS = [
	"final",
	"top4",
	"top6",
	"playoffs",
	"notLast",
] as const;

export const objectiveTarget = z.enum(OBJECTIVE_TARGETS);

/**
 * How a verdict was met or missed, if not just met or missed by far (#2236): a
 * title, or a miss by one place or by one round.
 */
export const verdictGrade = z.enum(["champion", "onePlace", "oneRound"]);
export type VerdictGrade = z.infer<typeof verdictGrade>;

/** The decision that causes a change: the id of its dilemma (plan 55). */
export const dilemmaId = z.string().min(1).max(128);

/**
 * What a decision of `team` leaves one of its split objectives of `season` at,
 * the season in play (plan 55, B1).
 */
export const objectiveChange = z.strictObject({
	team: teamId,
	season: z.int(),
	objective: z.string().min(1).max(64),
	target: objectiveTarget,
	dilemma: dilemmaId,
});
export type ObjectiveChange = z.infer<typeof objectiveChange>;

/**
 * Set on an objective already under way when the user took over the club
 * (plan 14, C7): met, it adds trust; missed, it takes none.
 */
const inherited = z.literal(true).optional();

export const placementObjective = z.strictObject({
	id: z.string().min(1).max(64),
	kind: z.literal("placement"),
	competition: competitionId,
	/** Absent when the league has no splits: the whole competition counts. */
	split: stageNameSchema.shape.split,
	target: objectiveTarget,
	inherited,
});
export const qualifyObjective = z.strictObject({
	id: z.string().min(1).max(64),
	kind: z.literal("qualify"),
	/** Met by a place at any of them. */
	to: z.array(competitionId).min(1).max(4),
	inherited,
});
export const boardObjective = z.discriminatedUnion("kind", [
	placementObjective,
	qualifyObjective,
]);
export type BoardObjective = z.infer<typeof boardObjective>;
