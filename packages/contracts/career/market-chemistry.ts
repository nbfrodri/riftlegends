import { z } from "zod";
import { playerId } from "../ids";
import { ROLES } from "../roles";

const pair = z.strictObject({
	partner: playerId,
	role: z.enum(ROLES),
	value: z.int().positive().max(100),
});

/** What changes in the user's lineup. No estimate until the slot is filled. */
export const chemistryChange = z.strictObject({
	role: z.enum(ROLES),
	outgoing: playerId.nullable(),
	incoming: playerId.nullable(),
	lost: z.array(
		pair.extend({
			target: z.int().positive().max(100),
			series: z.int().nonnegative().nullable(),
		}),
	),
	recovered: z.array(pair),
});
