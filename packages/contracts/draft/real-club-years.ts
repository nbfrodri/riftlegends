import { z } from "zod";

// Plan 17 (#2052): `content/real/club-years.json`, since when each real player
// had been at his club: a row for each one he played for in the last season,
// written by `pnpm data:content` from `player-careers.json`.

export const realClubYears = z.array(
	z.strictObject({
		id: z.string().min(1),
		team: z.string().min(1),
		/** The first of the years in a row, up to the season before the content's. */
		since: z.int().positive(),
	}),
);
export type RealClubYears = z.output<typeof realClubYears>;
