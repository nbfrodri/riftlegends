import { z } from "zod";
import { PLAYER_ATTRIBUTES } from "./player-attributes.ts";

// Plan 53: attributes and pool of a real player rated in a past season, the
// same for the legends and for the players without a team.

const text = z.string().trim().min(1);
const attribute = z.enum(PLAYER_ATTRIBUTES);

export const pastRating = z.strictObject({
	attributes: z.record(attribute, z.int().min(40).max(97)),
	estimated: z.array(attribute),
	mains: z.array(text),
	secondary: z.array(text),
	weak: z.array(text),
	mastery: z
		.array(z.strictObject({ champion: text, value: z.int().min(40).max(90) }))
		.min(1),
});
