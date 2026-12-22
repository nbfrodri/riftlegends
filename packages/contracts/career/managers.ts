import { z } from "zod";
import { COUNTRY_CODES } from "../country-codes";
import { teamId } from "./schemas";

// The managers of the AI clubs (plan 52, §4.2; #1758): who each one is, its
// profile and the seasons its reputation reads, as the career's state keeps
// them.

/**
 * What a manager weighs more (plan 52, §4.2): Buyer, Youth, Win now, Saver
 * and Steady, whose neutral weights choose what the user's breakdown puts
 * first.
 */
export const MANAGER_PROFILES = [
	"buyer",
	"youth",
	"winNow",
	"saver",
	"steady",
] as const;
export const managerProfile = z.enum(MANAGER_PROFILES);
export type ManagerProfile = z.infer<typeof managerProfile>;

const count = z.int().min(0);

/** A closed season as the reputation reads it (plan 14 §6, R1). */
export const seasonRecordSchema = z.strictObject({
	season: z.int(),
	level: count,
	placement: z.int().min(1),
	teams: z.int().min(1),
	titles: z.array(count).readonly(),
});

/** A manager of the AI (plan 52, P1): generated, never a real person. */
export const aiManager = z.strictObject({
	/**
	 * `manager-<n>`, growing in the order the career generated them; past the
	 * first ones, `n` starts with the season's year (`manager-202701`).
	 */
	id: z.string().regex(/^manager-[1-9]\d{0,5}$/),
	/** Invented, 3 to 12 ASCII characters, never a real one (plan 16, N1). */
	nick: z.string().regex(/^[A-Za-z0-9]{3,12}$/),
	/** Of the players of its club's league; absent if none has one. */
	nationality: z
		.string()
		.refine((code) => COUNTRY_CODES.has(code))
		.optional(),
	profile: managerProfile,
	/** Its club, or none while it waits for one (plan 52, §4.5). */
	team: teamId.nullable(),
	/** The season it took its club. */
	since: z.int(),
	/** Its club when it was generated: the reputation without seasons (R2). */
	start: z.strictObject({
		level: count,
		placement: z.int().min(1),
		teams: z.int().min(1),
	}),
	/** Its last closed seasons with a club, oldest first (R1). */
	records: z.array(seasonRecordSchema).max(3).readonly(),
});
export type AiManager = z.infer<typeof aiManager>;
