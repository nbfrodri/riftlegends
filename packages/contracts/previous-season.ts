import { z } from "zod";
import { ROLES } from "./roles";
import { statSums, teamStatSums } from "./stats";

const id = z.string().min(1);

/** Last published season, including players outside today's rosters (plan 42). */
export const previousSeason = z.strictObject({
	year: z.int().positive(),
	players: z.array(
		statSums.safeExtend({
			league: id,
			player: id,
			role: z.enum(ROLES),
			games: z.int().positive(),
		}),
	),
	teams: z.array(
		teamStatSums.safeExtend({
			league: id,
			team: id,
			games: z.int().positive(),
		}),
	),
});
export type PreviousSeason = z.infer<typeof previousSeason>;
