import { z } from "zod";
import { managerProfile } from "./managers";

// What an AI club weighs in a management decision (plan 52, §4.1), as its
// facts tell it: the lines of the breakdown the user would see. A career keeps
// hundreds a year, so each line is just its factor and its points.

/** What a line of a management decision's breakdown measures. */
export const CLUB_DECISION_FACTORS = [
	/** A gap of the squad or the staff that the option fills. */
	"need",
	/** The current level it brings. */
	"level",
	/** Room to grow: youth, regens. */
	"potential",
	/** Veterans and their years. */
	"experience",
	/** The money it spends, in negative points. */
	"cost",
	/** His club has him up for sale. */
	"forSale",
	/** How long it binds the club. */
	"contract",
	/** He asked his club to let him go. */
	"request",
	/** Nobody else would come and the club could not play: no limit counts. */
	"lastResort",
] as const;
export type ClubDecisionFactor = (typeof CLUB_DECISION_FACTORS)[number];

export const clubDecision = z.strictObject({
	/** The points of each factor that weighs something. */
	points: z.partialRecord(z.enum(CLUB_DECISION_FACTORS), z.int()),
	/**
	 * What its manager's profile adds: 0 if it decided by ruling out others.
	 * Absent if it changes nothing.
	 */
	profile: z
		.strictObject({ profile: managerProfile, points: z.int() })
		.exactOptional(),
});
export type ClubDecision = z.infer<typeof clubDecision>;
