import { z } from "zod";
import {
	STAFF_ATTRIBUTES,
	STAFF_ROLES,
	staffMember,
	staffPositions,
} from "../staff";
import { positionMastery } from "./ai";
import { annualBefore, annualChanges } from "./developed";
import { ROLES, seriesOptions } from "./index";
import { matchContent } from "./match";

// The database section (#443): every player and team of a content set, with
// what the content brings and nothing more.

const option = seriesOptions.shape.teams.element;
const attributes = option.shape.players.element.shape.attributes;

/** What a player is compared with (#865): players of the role in each. */
export const ROLE_AVERAGE_REFERENCES = [
	"league",
	"region",
	"world",
	/** Starters of the top leagues. */
	"starters",
] as const;

/** What `content.database` answers. Teams and players follow the content order. */
export const contentDatabase = z.strictObject({
	staff: z
		.strictObject({
			members: z.array(
				staffMember.extend({
					/** `null` without a club (plan 29, hiring). */
					team: option.shape.id.nullable(),
					levels: z.record(z.enum(STAFF_ROLES), z.int().min(0).max(100)),
				}),
			),
			averages: z.partialRecord(
				z.enum(STAFF_ROLES),
				staffMember.shape.attributes,
			),
			weights: z.record(
				z.enum(STAFF_ROLES),
				z.partialRecord(
					z.enum(STAFF_ATTRIBUTES),
					z.union([z.literal(1), z.literal(2)]),
				),
			),
			positions: z.record(z.string(), staffPositions),
		})
		.optional(),
	teams: z.array(
		option
			.pick({ id: true, name: true, seed: true, coach: true, league: true })
			.extend({
				short: matchContent.shape.teams.element.shape.short,
				/** Named after its top league; second divisions share it (#865). */
				region: option.shape.league,
			}),
	),
	players: z.array(
		option.shape.players.element.extend({
			team: option.shape.id.nullable(),
			level: z.int().min(0).max(100),
			/** The main position first and then the ones they know (plan 50, U1). */
			positions: z.array(positionMastery).min(1),
			/** A bench player rather than the starter of the role. */
			sub: z.boolean(),
			/** What his age makes of him; only in a career (plan 16, #1434). */
			development: z
				.strictObject({
					age: z.int(),
					/** Nobody knows when he was born: the median of his role. */
					estimated: z.boolean(),
					/** One age when it is known, and otherwise a range. */
					peak: z.strictObject({ min: z.int(), max: z.int() }),
					/** What the last preseason changed, if anything that is seen. */
					last: z
						.strictObject({
							levelBefore: z.int(),
							/** The figures of `changes` in the season before. */
							before: annualBefore,
							changes: annualChanges,
						})
						.optional(),
				})
				.optional(),
		}),
	),
	/** Each attribute's whole mean by role and reference (#865). */
	averages: z.array(
		z.strictObject({
			role: z.enum(ROLES),
			reference: z.enum(ROLE_AVERAGE_REFERENCES),
			/** The league or region averaged; only for those references. */
			group: option.shape.id.optional(),
			attributes,
		}),
	),
});

export type ContentDatabase = z.infer<typeof contentDatabase>;
