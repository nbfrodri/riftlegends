import { z } from "zod";
import { playerId } from "../ids";
import { PLAYER_ATTRIBUTES } from "./player-attributes";

const rating = z.int().min(0).max(100);

/** New value, then age, work ethic, ceiling and training in hundredths. */
export const annualChanges = z.partialRecord(
	z.enum(PLAYER_ATTRIBUTES),
	z.tuple([rating, z.int(), z.int(), z.int(), z.int()]),
);

export type AnnualChanges = z.infer<typeof annualChanges>;

export const developedPlayers = z
	.array(
		z.strictObject({
			player: playerId,
			age: z.int().min(0),
			/** Without a birth date, the median of his role. */
			estimated: z.literal(true).optional(),
			level: rating,
			attributes: annualChanges,
		}),
	)
	.min(1);
