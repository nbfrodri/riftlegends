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
 * ended), and the chance per minute up that one falls (#1197). `converted`
 * are the takes by the winner of a fight within 60 s of its last death. All
 * that happens in those 60 s is `censored`: the takes of both teams and the
 * seconds up are out of the chance, as the simulation adds the conversions on
 * its own (#1347).
 */
const dragonWait = z.strictObject({
	taken: count,
	converted: count,
	upSeconds: count,
	censored: z.strictObject({ taken: count, seconds: count }),
	perMinuteBp: bp,
});
/** A span of the game: 20:00 to 25:00, to 30:00 and from there on. */
const byBaronSpan = <T extends z.ZodType>(value: T) =>
	z.tuple([value, value, value]);
/** Barons that fell and seconds they were up, out of the 60 s after a won fight. */
const baronWait = byBaronSpan(
	z.strictObject({ taken: count, upSeconds: count, perMinuteBp: bp }),
);
/** Fights won, and barons their winner takes within 60 s, each baron once. */
const wonFights = z.strictObject({ fights: count, barons: count, bp });
/** Chases, and those that kill two or more. */
const chase = z.strictObject({ fights: count, more: count, bp });
/** The barons among what the winners of a fight took with it up. */
const baronShare = z.strictObject({ barons: count, takes: count, bp });
const baronShares = z.tuple([baronShare, baronShare, baronShare]);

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

/** Towers that fall in one minute, per 100 games that reach it (#1220). */
const towerMinute = z.strictObject({
	minute: count,
	games: count,
	towers100: count,
	winner100: count,
});
/** The winner's towers before a minute: quartiles over the games that reach it. */
const towerQuartiles = z.strictObject({
	minute: count,
	games: count,
	p25: count,
	p50: count,
	p75: count,
});
/** Games of the winner's first inhibitor with this many defenders alive. */
const defenders = z.strictObject({
	games: count,
	bp,
	end30Bp: bp,
	end60Bp: bp,
});

const minuteLevels = z.array(z.number().int().min(10).max(200));

/** How many per game: per 100 games, and P10, P50 and P90 over every game. */
const perGame = z.strictObject({
	games: count,
	per100: count,
	p10: count,
	p50: count,
	p90: count,
});
/** Where a pick's victim died, from the victim's side (#1394). */
const PICK_ZONES = [
	"lane-top",
	"lane-mid",
	"lane-bot",
	"own-jungle",
	"enemy-jungle",
	"river",
	"pit",
	"base",
] as const;
export const byKey = <const K extends readonly string[]>(keys: K) =>
	z.strictObject(
		Object.fromEntries(keys.map((key) => [key, count])) as Record<
			K[number],
			typeof count
		>,
	);

/** Where the timeline aggregates come from. */
export const timelineProvenance = z.strictObject({
	source: z.literal("Leaguepedia"),
	domain: z.literal("lol.fandom.com"),
	licence: z.string().min(1),
	attribution: z.string().min(1),
	season: z.number().int(),
});

/** Games used per league. */
export const timelineGames = z.strictObject({
	CBLOL: count.optional(),
	LCK: count.optional(),
	LCP: count.optional(),
	LCS: count.optional(),
	LEC: count.optional(),
});

/**
 * One role in the pro games with a timeline (plan 42, D10): wards placed,
 * cleared and control wards placed per vision point, in basis points over
 * `games` player-games, and the gold lead at 15:00 over the lane rival.
 */
const roleReference = z.strictObject({
	games: count,
	wardsPlacedBp: count,
	wardsClearedBp: count,
	controlWardsBp: count,
	gd15: z
		.strictObject({
			games: count,
			p10: z.number().int(),
			p50: z.number().int(),
			p90: z.number().int(),
		})
		.refine(
			({ p10, p50, p90 }) => p10 <= p50 && p50 <= p90,
			"GD@15 percentiles must satisfy p10 <= p50 <= p90",
		),
});

/**
 * Aggregates of Riot match timelines hosted by Leaguepedia. Only figures that
 * summarise many games: no game, team or player is stored. LPL has no
 * timelines, so it is not a key.
 */
export const realTimelinesSchema = z
	.strictObject({
		provenance: timelineProvenance,
		games: timelineGames,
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
			 * K10 (#1898): the fights of two or more deaths from 14:00 that
			 * start with the ten players up, but for those in the jungle before
			 * 20:00: added up by league, and their squares by game. `zones`: of
			 * all from 14:00, those with their first death in a jungle quadrant.
			 */
			k10: z.strictObject({
				leagues: z.record(
					z.string(),
					z.strictObject({ fights: count, squares: count }),
				),
				zones: z.strictObject({ fights: count, jungle: count, bp }),
			}),
			/**
			 * K26 (#1983): the fights from 14:00 that start with their winner two
			 * players up over the rival, and three or more, with two or more rivals
			 * standing; `more`, those where it kills two or more.
			 */
			k26: z.strictObject({
				chases: z.strictObject({ two: chase, three: chase }),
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
				/**
				 * The barons (#1254): games with 0 to 4 and with 5 or more; how
				 * often one falls without a won fight, the first and the rest; and
				 * its share of what the winner of a fight takes in the next 60 s
				 * while he has 1, 2 and 3 or more players up over the rival: by span
				 * with the base shut, the first and the rest, and with it open.
				 * `afterPick` (#1982), as `alone`: the minute after a lone kill while
				 * its side has more players up. `won`: the fights won with the baron
				 * up, a lone kill or two deaths and more, and the barons their winner
				 * takes within 60 s.
				 */
				baron: z.strictObject({
					perGame: z.tuple([count, count, count, count, count, count]),
					alone: z.strictObject({ first: baronWait, later: baronWait }),
					afterPick: z.strictObject({ first: baronWait, later: baronWait }),
					won: z.strictObject({ lone: wonFights, more: wonFights }),
					afterFight: z.strictObject({
						first: byBaronSpan(baronShares),
						later: byBaronSpan(baronShares),
						open: baronShares,
					}),
				}),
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
		 * winner's first inhibitor to the end; games 3,000 or more of total
		 * gold apart at 20:00 and how many the team behind wins (K4).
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
			comebacks: z.strictObject({ games: count, won: count, wonBp: bp }),
		}),
		/**
		 * Base pace (plan 39, §9; #1220): references, not bands. Towers per
		 * 100 games in each minute from 14 to 25 (all of them: the digest does
		 * not tell lane towers apart), both teams and the winner's, and the
		 * winner's towers before minutes 20, 22 and 25. Barons per 100 games
		 * and the share after which the baron's team takes an inhibitor or
		 * wins within 180 s. K45's nexus lines by stretch: last inhibitor to
		 * the first nexus tower, to the second and to the nexus. The
		 * winner's first inhibitor by the loser's players alive (0 to 5), and
		 * the share of those games that end within 30 and 60 s.
		 */
		base: z.strictObject({
			laneTowers: z.strictObject({
				minutes: z.array(towerMinute).length(12),
				winner: z.tuple([towerQuartiles, towerQuartiles, towerQuartiles]),
			}),
			baron: z.strictObject({
				barons: count,
				per100Games: count,
				inhibitor: count,
				inhibitorBp: bp,
				win: count,
				winBp: bp,
			}),
			nexusLine: z.strictObject({
				toFirstTower: spread,
				toSecondTower: spread,
				toNexus: spread,
			}),
			firstInhibitor: z.strictObject({
				games: count,
				byAlive: z.tuple([
					defenders,
					defenders,
					defenders,
					defenders,
					defenders,
					defenders,
				]),
			}),
		}),
		/**
		 * Per role (plan 42, D10): the pro ward split that estimates the wards
		 * of a simulated game from its vision, and the GD@15 spread for #1301.
		 */
		roles: z.strictObject(
			Object.fromEntries(ROLES.map((role) => [role, roleReference])) as Record<
				(typeof ROLES)[number],
				typeof roleReference
			>,
		),
		/**
		 * Kinds of play per game (plan 45, #1394): only aggregates, no game.
		 * Kill moments are deaths at most 15 s apart (K20's fight); a pick is a
		 * moment of a single death from 14:00. Ganks, roams, invades and dives
		 * read who killed, who assisted and where; the map zones are
		 * approximations (`timeline-zones.ts` of the pipeline).
		 */
		variety: z.strictObject({
			/** K62: kill moments in the whole game and before 14:00. */
			moments: z.strictObject({ all: perGame, before14: perGame }),
			/** K63 and K64: single-death moments, and the picks' victims by role and zone. */
			single: z.strictObject({
				before14: perGame,
				from14: perGame,
				from14Roles: byKey(ROLES),
				from14Zones: byKey(PICK_ZONES),
			}),
			/** K65: laners killed in a lane before 14:00 with the other jungler in the kill. */
			ganks: perGame,
			/** K72 (#1535): of those gank kills, how many and those that are the only death of their moment. */
			loneGanks: z.strictObject({ kills: count, lone: count, bp }),
			/** K66: plates per game and per 100 games in 5-minute spans (the last one open). */
			plates: z.strictObject({
				perGame,
				spans: z.array(z.strictObject({ from: count, plates100: count })),
			}),
			/** K67: grubs taken per 100 games; games where one team took every grub taken, both took some, or none. */
			grubs: z.strictObject({
				games: count,
				takenPer100: count,
				sweepBp: bp,
				splitBp: bp,
				noneBp: bp,
			}),
			/**
			 * K68: defenders killed in reach of their own standing outer or inner
			 * turret, in all the game and before 14:00; deaths of the attackers hit
			 * by the other team's standing turret; and the defenders' share of both.
			 */
			dives: z.strictObject({
				kills: perGame,
				killsBefore14: perGame,
				diverDeaths: perGame,
				successBp: bp,
			}),
			/**
			 * K69: kills in the victim's own jungle before 14:00, and deaths at level 1:
			 * how many, the games with at least one and their share of all games.
			 */
			invades: z.strictObject({
				kills: perGame,
				level1: z.strictObject({ deaths: count, gamesWith: count, bp }),
			}),
			/** K70: kills before 14:00 with the mid in a side lane or the support out of the bot lane. */
			roams: perGame,
		}),
		/**
		 * K24 to K27, by the simulation's rules: the kills of a top or a mid with
		 * no assistant, the kills of a player with three or more since his last
		 * death (#540), the aces, with each death as long as the simulation's
		 * timer says, and the games whose longest streak reaches 5 and 7 (#1927).
		 * `withBp` is the share of games that have one.
		 */
		kills: z.strictObject({
			unassisted: perGame,
			shutdowns: z.strictObject({ ...perGame.shape, withBp: bp }),
			aces: z.strictObject({ games: count, total: count, withBp: bp }),
			streaks: z.strictObject({ games: count, fiveBp: bp, sevenBp: bp }),
			/**
			 * Who takes a team's next kill (#540): how much more often, per 1,000, a
			 * player with 0 to 7 or more kills than one with none, and each role's
			 * share of all the kills, per 10,000.
			 */
			weights: z.strictObject({
				kills: z.array(count.min(1)).length(8),
				shares: byKey(ROLES),
			}),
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
