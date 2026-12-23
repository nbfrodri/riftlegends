import { z } from "zod";

// Plan 17, C3 (#1615): `content/real/player-careers.json`, the regions and the
// clubs of each real player by year, as far as Leaguepedia's answers to
// `pnpm data:legends` tell. A year without clubs is unknown, not clubless.

const text = z.string().min(1);

const careerYear = z.strictObject({
	year: z.int().positive(),
	/** Ids of the top league of each region the player competed in. */
	regions: z.array(text).readonly(),
	/** Club names of that time. */
	clubs: z.array(text).readonly(),
});
export type CareerYear = z.output<typeof careerYear>;

export const realPlayerCareers = z.strictObject({
	provenance: z.strictObject({
		source: text,
		domain: text,
		retrievedAt: text,
		licence: text,
		attribution: text,
	}),
	players: z.array(z.strictObject({ id: text, years: z.array(careerYear) })),
});
export type RealPlayerCareers = z.output<typeof realPlayerCareers>;
