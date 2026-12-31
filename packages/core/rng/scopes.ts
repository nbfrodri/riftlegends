/**
 * Registry of RNG scopes. Each number feeds `deriveSeed`, so it must never be
 * reused or renumbered: doing so would change every saved game and golden.
 */
export const SCOPES = {
	draft: 1,
	match: 2,
	ai: 3,
	/** The AI's side choice (issue #305). */
	side: 4,
	/** Who scores and who assists each kill of a match (issue #346). */
	matchAttribution: 5,
	/** Competition draws: game-1 priority, Swiss, groups and the final tiebreak (plan 12). */
	competition: 6,
	/** Seconds between casualties inside a fight (issue #366). */
	matchFightTiming: 7,
	/** Pit attendance and opposing Smite for objective steals (issue #508). */
	matchSteal: 8,
	/** Scheduling draws within a season (plan 12). */
	schedule: 9,
	/** First-round draws of elimination brackets (plan 12 §6, #626). */
	stageDraw: 10,
	/** Preseason and vacancy offers of the career, by season and day (plan 14 §6, O7). */
	offers: 11,
	/** Who dies in a lane, gank or fight kill, by role (issues #410 and #1227). */
	matchVictim: 12,
	/**
	 * Whether a gank, lane, hunt or fight was played under the loser's tower,
	 * by game, minute and contest (plan 45, E4, #1398).
	 */
	matchUnderTower: 13,
	/** Personal peak shift by career seed and player (plan 16). */
	agePeak: 14,
	/** The seed of each season of a career after its first, by year (#1429). */
	season: 15,
	/** The AI managers, by season, catalog index and club (plan 52, §4.7). */
	managers: 16,
	/** Fictional players' starting personalities, by player id (plan 17). */
	playerPersonality: 17,
	/** Annual estimates by user team, player and attribute (plan 19). */
	scouting: 18,
	/** The elements of a map's dragons, by game (plan 35, #910). */
	matchDrakes: 19,
	/** Player's threshold by season, market window and bidding club (plan 17). */
	market: 20,
	/** Market estimates by user team, person and season (plan 30). */
	valuation: 21,
	/** Regional SoloQ standings by player and week (plan 19). */
	soloq: 22,
	/** A staff's error with a champion, by team, patch and role (plan 18). */
	metaReading: 23,
	/** The changes of each patch of a career, by its number (plan 18). */
	metaPatch: 24,
	/** The samples of a win probability, never a real game (plan 37). */
	odds: 25,
	/** Who retires at the close of a season, by season, draw and player (plan 16). */
	retirement: 26,
	/** Which of two dilemmas as important comes up, by day and club (plan 55). */
	dilemmas: 27,
	/** The advice on a ban or pick of the user, apart from the AI's own draws (plan 59). */
	assist: 28,
	/** The regens of a year, by season, number (0, their positions) and region (plan 16). */
	regen: 29,
	/** The secondary position of a regen, by season, number and region (plan 50). */
	regenRoles: 30,
	/** A staff member's lifelong rate of decline, by person (plan 29). */
	staffAging: 31,
} as const;

/**
 * Registry of match contest ids. Each one is the last word of its contest's
 * stream, `deriveSeed(seed, SCOPES.match, game, minute, id)`, and also keys
 * its kill attribution and steals, so the same rules apply: never reuse or
 * renumber one, and add new contests here so two of them cannot share a stream.
 */
export const CONTEST_IDS = {
	laneTop: 1,
	laneMid: 2,
	laneBot: 3,
	gank: 4,
	dragon: 10,
	herald: 11,
	baron: 12,
	elder: 13,
	/** Void grubs (issue #361). */
	grub: 14,
	push: 20,
	fight: 30,
	/** Hunts, the pick-offs from 14:00 of plan 45, E2 (#1396; reserved by #356). */
	hunt: 40,
	/** Plan 45, E3 (#1397): sieges that poke before a living objective (reserved by #356). */
	poke: 41,
	/** Plan 45, E4 (#1398): dives under a standing tower (reserved by #356). */
	dive: 42,
	/** Plan 45, E3 (#1397): sieges on side pressure (reserved by #356). */
	sidePressure: 43,
	/** Plan 45, E5 (#1399): invades into the rival's jungle (reserved by #356). */
	invade: 44,
	/** #355: which side starts a fight (reserved by plan 08). */
	fightInitiative: 45,
	/** The conversion window after a won fight (issue #530). */
	conversion: 46,
	/**
	 * Plan 45, E6 (#1400): roams after a kill in another lane, by the contest
	 * of that kill (new; 47 stays reserved).
	 */
	roam: 48,
	/** Plan 45, E1 (#1395): the minutes with a gank and its lane. */
	gankSchedule: 49,
	/** Plan 45, E1 (#1395): the minute of each lane in each span. */
	laneSchedule: 50,
	/** Plan 45, E1 (#1395): the minutes the grubs are contested in. */
	grubSchedule: 51,
	/** Plan 45 (#1396): how long the winner of a fight takes to go for an objective. */
	conversionDelay: 52,
	/** Plan 45 (#1396): how many the winner of a fight loses, from the pros. */
	fightTrade: 53,
	/** Plan 45 (#1467): whether the winner's deaths come first, between or last. */
	fightOrder: 54,
	/** K19: whether a side goes for its first inhibitor in a minute before 25:00. */
	firstInhibitor: 55,
	/** #1535: the pros' moment around a gank kill, the trade that follows it. */
	gankTrade: 56,
	/** #1474: whether a side with the rival's base open goes for the next inhibitor in a minute. */
	nextInhibitor: 57,
	/**
	 * #1478: whether a side goes for the lanes' inner towers in a minute; with
	 * the baron, whether the winner of a fight goes for one, by the second of the
	 * fight and the lanes it has open (#2027).
	 */
	innerTower: 58,
	/** #1848: whether a side without the reach of a push goes for the base turrets in a minute. */
	baseTurret: 59,
	/** #1254: whether the winner of a fight goes for the baron that is up. */
	baronChoice: 60,
	/** #1983: whether a chase that killed goes on to the next player. */
	chase: 61,
	/** #1951: a siege of the nexus against defenders who are up, and what it ends in. */
	nexusSiege: 62,
	/** #1951: the fight at the base that stops a siege of the nexus. */
	baseFight: 63,
	/** #2028: the plates of each lane's outer towers before 15:00. */
	platesTop: 64,
	platesMid: 65,
	platesBot: 66,
	/** #2073: whether the winner of a fight ends the game with the rival's base shut. */
	closing: 67,
	/** #2073: how many defenders fall to the winner who ends the game, and who. */
	nexusDefence: 68,
} as const;
