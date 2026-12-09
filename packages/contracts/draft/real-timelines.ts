import { z } from "zod";
import { ROLES } from "./index.ts";

/** Basis points: 10 000 is 100 %. */
const bp = z.number().int().min(0).max(10_000);
const count = z.number().int().min(0);

const taken = z.strictObject({
	taken: count,
	more: count,
	fewer: count,
	moreBp: bp,
	fewerBp: bp,
});

const margin = z.strictObject({
	margin: z.enum(["1", "2", "3+"]),
	fights: count,
	converted: count,
	bp,
});

/** Seconds of game: P10, P50 and P90 over the games where it happened. */
const spread = z.strictObject({
	games: count,
	p10: count,
	p50: count,
	p90: count,
});
/** Games where it happened, and their share of all games. */
const share = z.strictObject({ games: count, bp });
/**
 * Dragons taken and the seconds they were up before they fell (or the game
 * ended), and the chance per minute up that one falls (#1197).
 */
const dragonWait = z.strictObject({
	taken: count,
	upSeconds: count,
	perMinuteBp: bp,
});
/** A spread over the games that last from `from` minutes up to the next bucket. */
const durationSpread = z.strictObject({ from: count, ...spread.shape });

/** Fights that start in a span of the game, from minute `from`. */
const fightSpan = z.strictObject({
	from: count,
	fights: count,
	per100Minutes: count,
	cleanBp: bp,
	tradeBp: bp,
	evenBp: bp,
	fourPlusBp: bp,
	fiveBp: bp,
});

/** Gold of one team in a game: P10, P50 and P90 over the games that reached the mark. */
const goldSpread = z.strictObject({ p10: count, p50: count, p90: count });
const goldMark = {
	games: count,
	/** Both teams of every game. */
	team: goldSpread,
	winner: goldSpread,
	loser: goldSpread,
};

const minuteLevels = z.array(z.number().int().min(10).max(200));

/**
 * Aggregates of Riot match timelines hosted by Leaguepedia. Only figures that
 * summarise many games: no game, team or player is stored. LPL has no
 * timelines, so it is not a key.
 */
export const realTimelinesSchema = z
	.strictObject({
		provenance: z.strictObject({
			source: z.literal("Leaguepedia"),
			domain: z.literal("lol.fandom.com"),
			licence: z.string().min(1),
			attribution: z.string().min(1),
			season: z.number().int(),
		}),
		/** Games used per league. */
		games: z.strictObject({
			CBLOL: count.optional(),
			LCK: count.optional(),
			LCP: count.optional(),
			LCS: count.optional(),
			LEC: count.optional(),
		}),
		bands: z.strictObject({
			/** K19: objectives taken with more or fewer players alive. */
			k19: z.strictObject({
				baron: taken,
				inhibitor: taken,
				tower: taken,
			}),
			/** K20: the fight winner takes an objective within 60 s, by kill margin. */
			k20: z.tuple([margin, margin, margin]),
			/** K21: late fights that end the game and deaths when the nexus falls. */
			k21: z.strictObject({
				lateFights: z.strictObject({ fights: count, closed: count, bp }),
				nexus: z.strictObject({ games: count, threeOrMore: count, bp }),
			}),
			/** K22: death time in seconds. */
			k22: z.strictObject({
				deaths: count,
				p10: count,
				p50: count,
				p90: count,
			}),
			/**
			 * K35 (plan 35): first dragon and baron, games with a soul and an
			 * elder, and how long the first dragon and the rest are up before
			 * they fall (#1197).
			 */
			k35: z.strictObject({
				firstDragon: spread,
				firstBaron: spread,
				soul: share,
				elder: share,
				dragonWait: z.strictObject({ first: dragonWait, later: dragonWait }),
			}),
			/**
			 * K38 (plan 36): players alive when the nexus falls. `fewer` is the
			 * band: the winner has fewer alive than the loser. The rest are a
			 * report: the winner at three or fewer against four or more, and the
			 * loser with all five alive and no death in the last minute.
			 */
			k38: z.strictObject({
				games: count,
				fewer: share,
				fewWinners: share,
				untouchedLosers: share,
			}),
			/**
			 * K44 (plan 39): shape of the fights (deaths at most 15 s apart, as
			 * in K20) that start from minute 14 to 25 and from 25 on. Fights per
			 * 100 minutes of game in the span; clean, one side loses nobody;
			 * trade, both lose players but not as many; even, both the same;
			 * 4+ and 5, the side that loses more loses at least four or five.
			 */
			k44: z.tuple([fightSpan, fightSpan]),
			/**
			 * K45 (plan 39): seconds from the winner's last inhibitor to the
			 * nexus when only two of its towers fall in between, in all games
			 * and by duration (under 25, 25-29, 30-34, 35-39 and 40+ minutes).
			 */
			k45: z.strictObject({
				all: spread,
				byDuration: z.tuple([
					durationSpread,
					durationSpread,
					durationSpread,
					durationSpread,
					durationSpread,
				]),
			}),
			/** K46 (plan 39): games by the loser's players dead (0 to 5) when the nexus falls. */
			k46: z.strictObject({
				games: count,
				loserDead: z.tuple([share, share, share, share, share, share]),
			}),
		}),
		/**
		 * Gold and structure pace (plan 38, #1113): only spreads and means over
		 * many games. Gold per team at 5, 10, ... minutes (while 30 games reach
		 * it) and at the last frame; per 5-minute span (0, 5, ..., 35 and
		 * later) the towers and inhibitors taken per 100 games; towers per
		 * game; seconds of the first tower, the first inhibitor and from the
		 * winner's first inhibitor to the end.
		 */
		pace: z.strictObject({
			gold: z.strictObject({
				minutes: z.array(z.strictObject({ minute: count, ...goldMark })),
				end: z.strictObject(goldMark),
			}),
			spans: z.array(
				z.strictObject({
					from: count,
					towers100: count,
					inhibitors100: count,
				}),
			),
			towers: z.strictObject({
				games: count,
				perGame: spread,
				winner100: count,
				loser100: count,
			}),
			firstTower: spread,
			firstInhibitor: spread,
			winnerInhibitorToEnd: spread,
		}),
		/** Median level per role and minute (1, 2, ...), in tenths of a level. */
		levelCurve: z.strictObject(
			Object.fromEntries(ROLES.map((role) => [role, minuteLevels])) as Record<
				(typeof ROLES)[number],
				typeof minuteLevels
			>,
		),
	})
	.refine((file) => {
		const lengths = Object.values(file.levelCurve).map((list) => list.length);
		return lengths.every((length) => length === lengths[0]);
	});

export type RealTimelines = z.infer<typeof realTimelinesSchema>;
