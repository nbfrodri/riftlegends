import { z } from "zod";
import { timelineGames, timelineProvenance } from "./real-timelines.ts";

const count = z.number().int().min(0);

/** A tower's falls and the seconds it stood exposed in a 5-minute span. */
const span = z.tuple([count, count]);
/** The spans from 15:00, 20:00, 25:00 and 30:00, and from 35:00 on. */
const spans = z.array(span).length(5);

/**
 * The pros' lane towers (#1478), from the same timelines as
 * `realTimelinesSchema`. Only counts over many games. Apart from
 * `pro-plays.json`, which stays under 6,000 characters (user, 14-12). The
 * core reads it to play matches, so any change to `pro-towers.json` changes
 * games and needs a `SIM_VERSION` bump.
 */
export const realProTowersSchema = z.strictObject({
	provenance: timelineProvenance,
	games: timelineGames,
	/**
	 * The outer towers, standing from the start, and the inner towers, exposed
	 * once their lane's outer tower is down: in each span, how many fell and
	 * the seconds they stood exposed.
	 */
	laneTowers: z
		.strictObject({ outer: spans, inner: spans })
		.refine(
			({ outer, inner }) =>
				outer.every(([falls], i) => falls > 0 && (inner[i]?.[1] ?? 0) > 0),
			"Each span needs outer falls and inner seconds: the core divides by them",
		),
	/**
	 * The fights from 20:00 that killed 3 or more of a team, by how many of
	 * its lanes the rival had opened (one, two or three), and those after
	 * which the rival took its first inhibitor within 60 s (#1848).
	 */
	bigFights: z
		.strictObject({
			fights: z.tuple([count, count, count]),
			inhibitors: z.tuple([count, count, count]),
		})
		.refine(
			({ fights, inhibitors }) =>
				inhibitors[2] > 0 &&
				fights.every((n, i) => n > 0 && (inhibitors[i] ?? 0) <= n),
			"Each count needs fights, no more inhibitors than fights, and inhibitors with three open: the core divides by them",
		),
	/** The base turrets that fell and those an inhibitor of their taker followed within 15 s (#1848). */
	baseTurretChain: z
		.strictObject({ followed: count, turrets: count })
		.refine(
			({ followed, turrets }) => turrets > 0 && followed <= turrets,
			"The core divides by the turrets, and no more are followed than fell",
		),
	/**
	 * The fights (two or more deaths) that started in the 30 s after an
	 * inhibitor fell from 25:00 whose owner had lost at most one player in
	 * the 40 s before, and the seconds looked in (#1848).
	 */
	inhibitorFights: z
		.strictObject({ fights: count, seconds: count })
		.refine(
			({ fights, seconds }) => fights > 0 && seconds > 0,
			"The core divides by the seconds and scales by the fights",
		),
	/**
	 * Of the fights won with the loser's base open (an inhibitor of it down),
	 * the seconds from the last death to the winner's first objective within
	 * 60 s, by 5-second span: 1–5 s, 6–10 s and so on (#1848).
	 */
	openBaseDelays: z
		.array(count)
		.length(12)
		.refine(
			(delays) => delays.some((n) => n > 0),
			"The core draws a delay from them",
		),
	/**
	 * The loser's base turrets standing a minute before the end in a lane
	 * with its inner tower down, in games where the winner had one of its
	 * inhibitors down then, and those that fell by the end (#1848).
	 */
	finalPush: z
		.strictObject({ fell: count, standing: count })
		.refine(
			({ fell, standing }) => standing > 0 && fell <= standing,
			"The core divides by the turrets standing, and no more fell than stood",
		),
});

export type RealProTowers = z.infer<typeof realProTowersSchema>;
