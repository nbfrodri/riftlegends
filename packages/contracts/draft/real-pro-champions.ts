import { z } from "zod";
import { timelineGames, timelineProvenance } from "./real-timelines.ts";

const count = z.number().int().min(0);
/** Picks below the cut and from it, or ranged and melee. */
const pair = z.tuple([count, count]);

/**
 * Who dies by his champion in the pros' games (#1548), from the same
 * timelines as `realTimelinesSchema`. Only counts and ratios over many games:
 * no game, team or player is stored. The core reads it to play matches, so
 * any change to `pro-champions.json` changes games and needs a `SIM_VERSION`
 * bump.
 */
export const realProChampionsSchema = z.strictObject({
	provenance: timelineProvenance,
	games: timelineGames,
	/**
	 * The laners by their champion's mobility: `from` is the first mobility
	 * of a mobile one, `picks` the picks of each laner role below it and from
	 * it, and `gank` and `dive` the mobile ones' deaths per pick over the
	 * others', per 10,000, by role and range: in the gank kills (K65's) and
	 * under their own standing outer or inner tower, the whole game.
	 * `towerGank` and `towerOther` split the latter into gank kills and the
	 * rest, so the core weighs each part apart.
	 */
	mobility: z.strictObject({
		from: z.number().int().min(1).max(10),
		picks: z.strictObject({ top: pair, mid: pair, bot: pair, support: pair }),
		gank: count,
		dive: count,
		towerGank: count,
		towerOther: count,
	}),
	/**
	 * The supports by their champion's range: the ranged picks and the melee
	 * ones, and the melee ones' deaths in fights (moments of two or more
	 * deaths) per pick over the ranged ones', per 10,000, by mobility.
	 */
	melee: z.strictObject({ picks: pair, fight: count }),
});

export type RealProChampions = z.infer<typeof realProChampionsSchema>;
