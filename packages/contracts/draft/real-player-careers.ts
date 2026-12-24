import { z } from "zod";
import { leaguepediaProvenance } from "./real-contract-ends.ts";

// Plan 17, C3 (#1615, #1980): `content/real/player-careers.json`, the regions
// and the clubs of each real player by year, written by `pnpm data:legends`.

const text = z.string().min(1);

const careerYear = z
	.strictObject({
		year: z.int().positive(),
		/** Ids of the top league of each region the player competed in. */
		regions: z.array(text).readonly(),
		/** Club names of that time. */
		clubs: z.array(text).readonly(),
		/**
		 * Why the club of a year with official games is unknown: Leaguepedia names
		 * no team, or they only played for a side put together for an event.
		 */
		unknown: z.enum(["no-team", "event-side"]).optional(),
	})
	.refine(({ clubs, unknown }) => clubs.length > 0 !== Boolean(unknown), {
		message: "A year has clubs or the reason they are unknown",
	});
export type CareerYear = z.output<typeof careerYear>;

export const realPlayerCareers = z.strictObject({
	provenance: leaguepediaProvenance,
	/** The season in play, the last one asked for. */
	season: z.int().positive(),
	players: z.array(z.strictObject({ id: text, years: z.array(careerYear) })),
});
export type RealPlayerCareers = z.output<typeof realPlayerCareers>;
