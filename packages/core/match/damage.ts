import { ROLES, type Role } from "@rift-legends/contracts";
import { SCALE } from "../math";
import { clamp, idiv, max, roundHalfEven } from "../math/int";
import {
	assistShareOf,
	type ChampionKind,
	damageShareOf,
	killShareOf,
} from "./champion-kind";
import { split } from "./economy";
import { PLAYER_FORM, TEAM_FORM } from "./form";

/**
 * Damage dealt to champions by role, per 10,000 (plan 08 table, Leaguepedia):
 * the base of the team split, before the kind, the length and the
 * performance of each player.
 */
export const DAMAGE_SHARE: Record<Role, number> = {
	top: 2256,
	jungle: 1672,
	mid: 2470,
	bot: 2812,
	support: 790,
};

/**
 * How each role's pro damage share moves per 10 minutes of game, per 10,000
 * (plan 08, #326): the ADC scales and the rest give way.
 */
const PER_10_MINUTES: Record<Role, number> = {
	top: -137,
	jungle: -51,
	mid: -38,
	bot: 320,
	support: -95,
};
/** The pro mean length and its P5 and P95, in seconds: the slope holds there. */
const MEAN_SECONDS = 1959;
const SHORTEST = 1501;
const LONGEST = 2553;
const TEN_MINUTES = 600;

/**
 * Damage weight of each role, in `ROLES` order and per 10,000: the pro share
 * of its champion's kind, moved by how long the game lasted as the pros'
 * share of its role moves (plan 08, #326).
 */
export function damageWeights(
	kinds: Readonly<Record<Role, ChampionKind | null>>,
	seconds: number,
): number[] {
	const from = clamp(seconds, SHORTEST, LONGEST) - MEAN_SECONDS;
	return ROLES.map((role) => {
		const base = DAMAGE_SHARE[role] * TEN_MINUTES;
		return roundHalfEven(
			damageShareOf(role, kinds[role]) * (base + PER_10_MINUTES[role] * from),
			base,
		);
	});
}

/**
 * A team's damage to champions from its box score (plan 08, K47, #1132): the
 * least-squares fit of the 4,756 pro teams of six leagues in 2026 on the
 * minutes, the minutes squared, the kills, the deaths and the assists. The
 * damage per minute grows with the game (items and levels) and with its fights.
 */
const TEAM = {
	/** 360.69 per minute and 36.847 per minute squared, over 360,000 s². */
	perSecond: 36_069 * 60,
	perSecondSquared: 3685,
	kill: 1443,
	death: 468,
	assist: 278,
	/**
	 * What the team's form of the day moves, per 10,000 at the edge of its
	 * roll: the pro P10–P90 of what the box score leaves unexplained (−18.7 %
	 * to +19.8 %: compositions and the day), for a roll whose P10–P90 is 80 %
	 * of its range.
	 */
	form: 2408,
};

export interface BoxScore {
	readonly kills: number;
	readonly deaths: number;
	readonly assists: number;
}

/**
 * The pro damage to champions of a team that played `seconds` with this box
 * score, moved by its `form` of the day (`Form.team`).
 */
export function teamDamage(
	seconds: number,
	box: BoxScore,
	form: number,
): number {
	const expected =
		roundHalfEven(
			TEAM.perSecond * seconds + TEAM.perSecondSquared * seconds * seconds,
			360_000,
		) +
		TEAM.kill * box.kills +
		TEAM.death * box.deaths +
		TEAM.assist * box.assists;
	return roundHalfEven(
		expected * (SCALE + roundHalfEven(TEAM.form * form, TEAM_FORM)),
		SCALE,
	);
}

/**
 * How a pro line's damage share moves with his share of the team's kills and
 * his assists per team kill, each over the pro mean of his role and kind, per
 * 10,000 (the same fit, by role, on the share over its kind's): the support's
 * damage follows his kills, not his assists.
 */
const ON_KILLS: Record<Role, number> = {
	top: 6288,
	jungle: 8410,
	mid: 6406,
	bot: 6181,
	support: 9073,
};
const ON_ASSISTS: Record<Role, number> = {
	top: 2506,
	jungle: 2495,
	mid: 2802,
	bot: 2448,
	support: 656,
};
/**
 * What a player's form of the day moves, per 10,000 at the edge of a normal
 * roll: the pro P10–P90 of the share that kills and assists leave unexplained
 * (champion, matchup, the day): top −28.5 % to +29.7 %, jungle −31.0 to
 * +33.7, mid −24.8 to +26.6, ADC −24.2 to +25.4 and support −32.9 to +36.7.
 * Each value gives that P10–P90 to the share once the five lines are split,
 * with the pro role shares and the rolls of the real starters of the role,
 * whose consistency (72 on average) narrows them (plan 08, K47).
 */
const ON_FORM: Record<Role, number> = {
	top: 5603,
	jungle: 5805,
	mid: 4875,
	bot: 4983,
	support: 5672,
};

/** No line deals less than this of its share: the lowest pro line, 13.5 %. */
const FLOOR = SCALE / 10;

/** One player's line, for his part of the damage. */
export interface Performance {
	readonly kills: number;
	readonly assists: number;
	readonly teamKills: number;
	/** His roll of the form of the day (`Form.players`). */
	readonly form: number;
}

/**
 * How much of his share a player deals, per 10,000: 10,000 for a pro line of
 * his role and kind on an average day. More of the team's kills, more assists
 * and a better day deal more (plan 08, K47, #1132).
 */
export function performance(
	role: Role,
	kind: ChampionKind | null,
	line: Performance,
): number {
	const of = (n: number) =>
		line.teamKills === 0 ? 0 : idiv(n * SCALE, line.teamKills);
	const kills =
		line.teamKills === 0 ? 0 : of(line.kills) - killShareOf(role, kind);
	const assists =
		line.teamKills === 0 ? 0 : of(line.assists) - assistShareOf(role, kind);
	return max(
		SCALE +
			roundHalfEven(ON_KILLS[role] * kills, SCALE) +
			roundHalfEven(ON_ASSISTS[role] * assists, SCALE) +
			roundHalfEven(ON_FORM[role] * line.form, PLAYER_FORM),
		FLOOR,
	);
}

/**
 * Splits the team's `damage` (see `teamDamage`) in `ROLES` order: by the
 * weight of each role and kind (see `damageWeights`) times the player's
 * `performance`, so a better line takes more of it and the sum stays the team's.
 */
export function playerDamage(
	damage: number,
	weights: readonly number[],
	performances: readonly number[],
): number[] {
	return split(
		damage,
		weights.map((w, i) => w * (performances[i] as number)),
	);
}
