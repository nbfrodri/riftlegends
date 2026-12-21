import { z } from "zod";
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
			/** A bench player rather than the starter of the role. */
			sub: z.boolean(),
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
