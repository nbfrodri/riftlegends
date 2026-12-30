import { z } from "zod";
import { isBirthDate } from "./age.ts";
import { COUNTRY_CODES } from "./country-codes.ts";
import { staffId, teamId } from "./ids.ts";
import { ROLES } from "./roles.ts";

export { type StaffId, staffId } from "./ids.ts";

// Plan 29: the staff card. Twenty-five ratings, the role Leaguepedia knows
// and the positions of a team. The manager decides who holds each position
// (#1439); a person performs by their attributes, not by their known role.

/** Twenty-five ratings from 0 to 100, five per area, in the order of §3. */
export const STAFF_AREAS = {
	draft: [
		"metaReading",
		"preparation",
		"poolManagement",
		"creativity",
		"liveReading",
	],
	tactics: ["gamePlan", "betweenGames", "tacticalPauses", "macro", "lateGame"],
	management: [
		"communication",
		"motivation",
		"egoManagement",
		"discipline",
		"languageSkill",
	],
	development: [
		"training",
		"youthDevelopment",
		"roleExpertise",
		"talentSpotting",
		"recovery",
	],
	mentality: [
		"experience",
		"openMindedness",
		"analysis",
		"composure",
		"reputation",
	],
} as const;

export const STAFF_ATTRIBUTES = Object.values(STAFF_AREAS).flat();

export type StaffAttribute = (typeof STAFF_ATTRIBUTES)[number];

/** The only ratings a season can change (plan 29, §5). */
export const STAFF_YEAR_ATTRIBUTES = [
	"experience",
	"analysis",
	"macro",
	"reputation",
	"talentSpotting",
	"creativity",
	"openMindedness",
] as const satisfies readonly StaffAttribute[];

/** The roles a member can bring from the content. */
export const KNOWN_STAFF_ROLES = [
	"headCoach",
	"assistantCoach",
	"analyst",
	"positionalCoach",
	"psychologist",
] as const;

/** Only the manager can give someone the sporting director post. */
export const STAFF_ROLES = [...KNOWN_STAFF_ROLES, "sportingDirector"] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];

/** A known role; only the positional coach has, and needs, a position. */
export const staffRole = z.discriminatedUnion("role", [
	z.strictObject({
		role: z.enum(["headCoach", "assistantCoach", "analyst", "psychologist"]),
	}),
	z.strictObject({
		role: z.literal("positionalCoach"),
		position: z.enum(ROLES),
	}),
]);

/** One post of a team (#1439); analysts have three slots, in order. */
export const staffPost = z.discriminatedUnion("role", [
	z.strictObject({
		role: z.enum([
			"headCoach",
			"assistantCoach",
			"psychologist",
			"sportingDirector",
		]),
	}),
	z.strictObject({
		role: z.literal("analyst"),
		slot: z.union([z.literal(0), z.literal(1), z.literal(2)]),
	}),
	z.strictObject({
		role: z.literal("positionalCoach"),
		position: z.enum(ROLES),
	}),
]);
export type StaffPost = z.output<typeof staffPost>;

export const rating = z.int().min(0).max(100);

/** One member of the staff, as the content will carry it (#1437). */
export const staffMember = z.strictObject({
	id: staffId,
	team: teamId,
	name: z.string().min(1).max(64),
	/** From Leaguepedia; the AI fills its positions with it. */
	knownRole: staffRole,
	/** An enum key makes the record exhaustive and rejects any other key. */
	attributes: z.record(z.enum(STAFF_ATTRIBUTES), rating),
	/** What was estimated rather than read; the card says so. */
	estimated: z
		.array(z.enum([...STAFF_ATTRIBUTES, "role", "languages", "birthDate"]))
		.optional(),
	nationality: z
		.string()
		.refine((code) => COUNTRY_CODES.has(code))
		.optional(),
	/** ISO 639-1 codes of the languages the person speaks. */
	languages: z.array(z.string().regex(/^[a-z]{2}$/)).min(1),
	/** `YYYY-MM-DD`, or `YYYY` when only the year is known. */
	birthDate: z
		.string()
		.refine((value) => isBirthDate(value))
		.optional(),
});
export type StaffMember = z.output<typeof staffMember>;

/**
 * The positions of a team, with their quotas: one head coach, one assistant,
 * up to three analysts, one coach per position, a psychologist and a director. An
 * absent position is empty. Nobody holds two positions.
 */
export const staffPositions = z
	.strictObject({
		headCoach: staffId.optional(),
		assistantCoach: staffId.optional(),
		analysts: z.array(staffId).max(3),
		/** At most one per position; any other key is rejected. */
		positionalCoaches: z.partialRecord(z.enum(ROLES), staffId),
		psychologist: staffId.optional(),
		sportingDirector: staffId.optional(),
	})
	.superRefine((positions, ctx) => {
		const held = [
			positions.headCoach,
			positions.assistantCoach,
			...positions.analysts,
			...Object.values(positions.positionalCoaches),
			positions.psychologist,
			positions.sportingDirector,
		].filter((person) => person !== undefined);
		const seen = new Set<string>();
		for (const person of held) {
			if (seen.has(person)) {
				ctx.addIssue({
					code: "custom",
					message: `Holds two positions: ${person}`,
				});
			}
			seen.add(person);
		}
	});
export type StaffPositions = z.output<typeof staffPositions>;
