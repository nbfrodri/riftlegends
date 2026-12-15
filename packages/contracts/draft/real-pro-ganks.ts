import { z } from "zod";
import { ROLES } from "./index.ts";
import { timelineGames, timelineProvenance } from "./real-timelines.ts";

const count = z.number().int().min(0);

/** One count per role, in the order of `ROLES`. */
const inOrder = z.array(count).length(ROLES.length);
/** One row per role of the gank's first victim, in the order of `ROLES`. */
const byFirst = z.array(inOrder).length(ROLES.length);

/**
 * The pros' gank moments that the simulation draws a gank's trade from
 * (#1535), from the same timelines as `realTimelinesSchema`. Only counts over
 * many games. Apart from `pro-plays.json`, which stays under 6,000 characters
 * (user, 14-12). The core reads it to play matches, so any change to
 * `pro-ganks.json` changes games and needs a `SIM_VERSION` bump.
 */
export const realProGanksSchema = z.strictObject({
	provenance: timelineProvenance,
	games: timelineGames,
	/**
	 * The gank moments: moments with a gank kill (K65) before 14:00, by the
	 * ganked side's deaths (row `k - 1`, 1 to 5) counted by the gankers' (0
	 * to 5), the roles of each side's other deaths, in the order of `ROLES`,
	 * by the gank's lane (top, mid and bot) and the role of its first victim
	 * (user, 14-12), and where those fell from the victim's side: a lane, the
	 * river, a pit, the victim's jungle or the enemy's. Without the moments
	 * with a roam kill, the roams' (E6).
	 */
	gankTrades: z.strictObject({
		/** First K65 victims in bot, including roam moments. */
		firstBot: z.strictObject({ bot: count, support: count }),
		score: z.array(z.array(count).length(6)).length(5),
		victims: z.array(byFirst).length(3),
		gankers: z.array(byFirst).length(3),
		zones: z.array(count).length(5),
	}),
});

export type RealProGanks = z.infer<typeof realProGanksSchema>;
