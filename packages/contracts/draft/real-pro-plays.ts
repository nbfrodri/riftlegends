import { z } from "zod";
import { ROLES } from "./index.ts";
import { byKey, timelineGames, timelineProvenance } from "./real-timelines.ts";

const count = z.number().int().min(0);
const byRole = byKey(ROLES);

/** One count per role in each lane. */
const byLane = z.strictObject({
	"lane-top": byRole,
	"lane-mid": byRole,
	"lane-bot": byRole,
});

/** One count per role, in the order of `ROLES` (#1535). */
const inOrder = z.array(count).length(ROLES.length);

/**
 * Kills by the set of roles that assisted them, by the killer's role: 16
 * counts, where bit `i` of the index is the `i`-th of the other four roles in
 * the order of `ROLES`.
 */
const sixteen = z.array(count).length(16);
const assistSets = z.strictObject(
	Object.fromEntries(ROLES.map((role) => [role, sixteen])) as Record<
		(typeof ROLES)[number],
		typeof sixteen
	>,
);

/** Seconds 1 to 60: index 0 is 1 s. */
const sixty = z.array(count).length(60);
/** First, interleaved and last (#1467); more, even and fewer (K19). */
const order = z.array(count).length(3);
/** Fights, those all in a lane, and the seconds counted over (#1465). */
const phase = z.tuple([count, count, count]);

/**
 * How the pros play the kills and the conversions that the simulation draws
 * from (plan 45, #1396), from the same timelines as `realTimelinesSchema`.
 * Only counts over many games: no game, team or player is stored. Hunts are
 * the single deaths from 14:00, fights the moments of two or more deaths from
 * 14:00 and ganks the gank kills (K65) by the lane of the kill. The core
 * reads it to play matches, so any change to `pro-plays.json` changes games
 * and needs a `SIM_VERSION` bump.
 */
export const realProPlaysSchema = z.strictObject({
	provenance: timelineProvenance,
	games: timelineGames,
	/** The killers by role; an execution has none. */
	killers: z.strictObject({ hunt: byRole, fight: byRole, gank: byLane }),
	/**
	 * Who assisted together, by the killer's role, in the kills where the
	 * killer's whole team could assist (up, or dead at most 10 s); an
	 * execution does not count.
	 */
	assistSets: z.strictObject({
		hunt: assistSets,
		fight: assistSets,
		gank: z.strictObject({
			"lane-top": assistSets,
			"lane-mid": assistSets,
			"lane-bot": assistSets,
		}),
	}),
	/**
	 * Of the K20 fights won by 1, 2 and 3 or more that the winner converted,
	 * the seconds from the last death to the first objective.
	 */
	conversionDelays: z.tuple([sixty, sixty, sixty]),
	/**
	 * The fights from 14:00 by how many the side that lost more lost (1 to 5,
	 * one row each), counted by the other side's deaths (0 to as many): an
	 * even fight counts on the diagonal.
	 */
	trades: z.tuple([
		z.array(count).length(2),
		z.array(count).length(3),
		z.array(count).length(4),
		z.array(count).length(5),
		z.array(count).length(6),
	]),
	/**
	 * As `trades`, the fights of two or more deaths from 2:00 to 14:00 that
	 * are not all in a lane and have no gank kill (K20, #1535): the early
	 * skirmishes of the jungle and the pits. The ganks make the rest.
	 */
	earlyTrades: z.tuple([
		z.array(count).length(2),
		z.array(count).length(3),
		z.array(count).length(4),
		z.array(count).length(5),
		z.array(count).length(6),
	]),
	/**
	 * The gank moments (#1535): moments with a gank kill (K65) before 14:00,
	 * by the ganked side's deaths (row `k - 1`, 1 to 5) counted by the
	 * gankers' (0 to 5), the roles of each side's other deaths, in the order
	 * of `ROLES`, and where those fell from the victim's side: a lane, the
	 * river, a pit, the victim's jungle or the enemy's. Without the moments
	 * with a roam kill, the roams' (E6). Not by lane: this file stays under
	 * 6,000 characters.
	 */
	gankTrades: z.strictObject({
		score: z.array(z.array(count).length(6)).length(5),
		victims: inOrder,
		gankers: inOrder,
		zones: z.array(count).length(5),
	}),
	/**
	 * Of the fights from 14:00 where the winner lost players too, by how many
	 * the loser lost (2, 3 and 4 or 5): the winner's deaths came first,
	 * between the loser's or last (#1467).
	 */
	deathOrder: z.tuple([order, order, order]),
	/** The seconds between one death and the next in the fights from 14:00 (0 to 15). */
	deathGaps: z.array(count).length(16),
	/**
	 * The fights of two or more deaths (K20's) that start in each phase, from
	 * 2:00 to 14:00, to 25:00 and after; those with every death in a lane; and
	 * the seconds played in it (#1465).
	 */
	fightRate: z.tuple([phase, phase, phase]),
	/**
	 * Each team's first inhibitor, taken with the baron's buff (up to 180 s
	 * after its baron) or not, by its players up against the rival's: more,
	 * as many and fewer (K19).
	 */
	firstInhibitors: z.strictObject({ baron: order, other: order }),
	/**
	 * Each team's first inhibitor by the minute it fell, from 20:00 to 29:59,
	 * and the seconds played in each of those minutes over every game (K19).
	 */
	firstInhibitorMinutes: z.strictObject({
		taken: z.array(count).length(10),
		seconds: z.array(count).length(10),
	}),
	/**
	 * The sieges of plan 45, E3: a team's plates of one lane tower, each 30 s
	 * or less after the last, from 14:00, that leave the tower up (the last
	 * plate falls with the tower).
	 */
	sieges: z.strictObject({
		/**
		 * The sieges that start in each phase (from 14:00, 20:00, 25:00, 30:00
		 * and 35:00) and the seconds a team's lane stood with a lane tower in it.
		 */
		rate: z.array(z.tuple([count, count])).length(5),
		/** The sieges that took one, two, three and four or more plates. */
		plates: z.array(count).length(4),
		/**
		 * The sieges followed within 90 s by the objective of a pit next to
		 * their lane (dragon: bot and mid; baron and herald: top and mid), and
		 * those of them the sieging team took.
		 */
		pokes: z.tuple([count, count]),
	}),
	/**
	 * The dives of plan 45, E4: a kill next to an outer or inner tower that
	 * stands, of the victim's side (a dive kill), or of the killer's with the
	 * tower hitting the victim (a diver's death).
	 */
	dives: z.strictObject({
		/**
		 * The dive plays, those kills 15 s or less apart with no help from the
		 * attacker's jungler and nobody else dying in their moment, that start
		 * from 2:00 to 14:00 and from 14:00, and the seconds a team's lane stood
		 * with its outer or inner tower in it.
		 */
		rate: z.tuple([z.tuple([count, count]), z.tuple([count, count])]),
		/** Plays the attacker only won, those where both sides lost players and those it only lost. */
		outcomes: z.tuple([count, count, count]),
		/**
		 * The other kills by kind of play (the gank kills, the rest before 14:00
		 * in the fights off the lanes and in the lanes, and from 14:00 the hunts
		 * and the fights): the dive kills, and the kills of the side that lost
		 * the moment with an outer or inner tower up in the kill's lane (in any
		 * lane, off the lanes).
		 */
		under: z.strictObject({
			gank: z.tuple([count, count]),
			lane: z.tuple([count, count]),
			earlyFight: z.tuple([count, count]),
			hunt: z.tuple([count, count]),
			fight: z.tuple([count, count]),
		}),
	}),
	/**
	 * The invades of plan 45, E5: lone kills (the only death of their moment)
	 * in the victim's own jungle from 2:00 to 14:00, by the minute of the game
	 * they fall in (2:00 to 2:59 first), with their victims and killers by
	 * role (an execution has no killer); and the deaths at level 1, by the
	 * victim's role, with the games that had one.
	 */
	invades: z.strictObject({
		minutes: z.array(count).length(12),
		victims: byRole,
		killers: byRole,
		level1: z.strictObject({ victims: byRole, games: count }),
	}),
	/**
	 * The roams of plan 45, E6, from 2:00 to 14:00, by lane (top, mid, bot).
	 * A roam kill falls in another lane with the killer's mid (top or bot) or
	 * support (top or mid) as author or assistant and without its jungler; a
	 * play is a moment with one. `situations` are the kills in that lane its
	 * roamer took no part in, `roamers` the top plays with the mid and with
	 * the support only, and the victims are those of the roam kills in moments
	 * of two or more deaths. `kinds` gives, for the mid and the support, the
	 * rate of the plays each champion kind roamed in (enchanter, tank, carry,
	 * engage, mage, assassin) over the role's, per 100 (user, 13-12).
	 */
	roams: z.strictObject({
		situations: z.tuple([count, count, count]),
		plays: z.tuple([count, count, count]),
		roamers: z.tuple([count, count]),
		killers: byRole,
		victims: byLane,
		kinds: z.strictObject({
			mid: z.tuple([count, count, count, count, count, count]),
			support: z.tuple([count, count, count, count, count, count]),
		}),
	}),
	/**
	 * The laners by their champion's mobility (#1548): `from` is the first
	 * mobility of a mobile one, `picks` the picks of each laner role below it
	 * and from it, and `gank` and `dive` the mobile ones' deaths per pick over
	 * the others', per 10,000, by role and range: in the gank kills (K65's)
	 * and under their own standing outer or inner tower, the whole game.
	 */
	mobility: z.strictObject({
		from: z.number().int().min(1).max(10),
		picks: z.strictObject({
			top: z.tuple([count, count]),
			mid: z.tuple([count, count]),
			bot: z.tuple([count, count]),
			support: z.tuple([count, count]),
		}),
		gank: count,
		dive: count,
	}),
	/**
	 * The supports by their champion's range (#1548): the ranged picks and
	 * the melee ones, and the melee ones' deaths in fights (moments of two or
	 * more deaths) per pick over the ranged ones', per 10,000, by mobility.
	 */
	melee: z.strictObject({
		picks: z.tuple([count, count]),
		fight: count,
	}),
});

export type RealProPlays = z.infer<typeof realProPlaysSchema>;
