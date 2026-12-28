import type { Role } from "@rift-legends/contracts";
import timelines from "../../content/real/timelines.json";
import { roundHalfEven } from "../../math/int";
import { PRO_BY_KIND } from "../champion-kind";

// Pro values of plan 08 the calibration reads, shared by its tests and by the
// report of `pnpm calibrate:match` (#1114).

type RoleShares = Readonly<Record<Role, readonly [number, number, number]>>;
/** Pro bands of plan 08 (Leaguepedia, 4,743 teams): mean, P10 and P90, in %. */
const KILL_SHARE: RoleShares = {
	top: [18.27, 0, 35.71],
	jungle: [22.63, 0, 42.86],
	mid: [24.91, 4.17, 45.45],
	bot: [29.05, 8.33, 50],
	support: [5.14, 0, 14.29],
};
const PARTICIPATION: RoleShares = {
	top: [51.84, 27.27, 75],
	jungle: [71.96, 50, 93.33],
	mid: [65.01, 42.86, 86.96],
	bot: [65.45, 41.67, 86.67],
	support: [73.99, 50, 94.44],
};

/**
 * K4: how often the team 3,000 or more of total gold behind at minute 20 wins,
 * in %: the pros' 10.1 (`pace.comebacks` of `timelines.json`: 80 of 791
 * games, standard error 1.1), 7 to 15 (user, 22-12).
 */
export const COMEBACKS = { min: 7, max: 15 } as const;

/**
 * K1: how often a side with 10 more points in every attribute wins, in %. A
 * design range of plan 08, not a count of the pros. 75 in the real pool and,
 * since #2028, 78 in the pools whose players are all alike (user, 27-12).
 */
export const FAVOURITE = { min: 60, max: 78, realMax: 75 } as const;

/**
 * K31: how many points more of its games a team wins with its mid's lane
 * pressure at 80 instead of 40. A design range of plan 34, not a count of the
 * pros: up to 5 until #2073 (user, 27-12).
 */
export const LANE_PRESSURE = { min: 1, max: 6 } as const;

/**
 * K10 (#1898; user, 23-12): the fights of a game from 14:00 with both teams
 * full, of either one (`fullTeamsOf`), in the 1,721 timelines of
 * `timelines.json`. From the mean of the league with the fewest (LCS, 3.38) to
 * the one with the most (LCP, 3.88), each three standard errors further (0.10
 * and 0.09): what one pro league differs from another.
 */
export const FULL_TEAMS = { pro: 3.65, min: 3.09, max: 4.14 } as const;

/**
 * K10 (#2028; user, 27-12): the side turrets (top and bot, outer to base) a
 * split team takes more than a front-to-back one, on average. The pros' 0.24
 * comes from the 1,703 of the 1,721 timelines of `timelines.json` matched to
 * their draft, by primary identity (`detectIdentities`), with side and
 * strength of the teams held equal: 31 split teams, mean 3.35, and 1,055
 * front-to-back ones, 3.14. So few that its standard error is 0.31: the band
 * is above 0 and up to two of them over the pros'.
 */
export const SPLIT_SIDE_TURRETS = { pro: 0.24, max: 0.85 } as const;

/**
 * K74 (#1926): the team 3,000 to 5,000 of total gold ahead at minute 20, in
 * the 1,721 timelines of `timelines.json`: the share of the 418 games it wins
 * (standard error 1.8 pp) and the gold it adds by minute 25 in the 403 still
 * going on (139). Bands of three standard errors, fixed before the change was
 * measured.
 */
export const SNOWBALL = {
	win: { pro: 0.835, min: 0.78, max: 0.889 },
	added: { pro: 1642, min: 1224, max: 2060 },
} as const;

/**
 * What K6 compares a pool with: the whole role, except the control pool's top.
 * Every champion of that pool is a carry, so its top is judged against the
 * pros' 188 carry tops (#1255, #1811; user, 22-12).
 */
export function proShares(pool?: string) {
	const { kill, spread } = PRO_BY_KIND.top.carry;
	if (pool !== "control" || !spread)
		return { killShare: KILL_SHARE, participation: PARTICIPATION };
	const [low, high] = spread.kill;
	const [mean, p10, p90] = spread.participation;
	return {
		killShare: { ...KILL_SHARE, top: [kill / 100, low / 100, high / 100] },
		participation: {
			...PARTICIPATION,
			top: [mean / 100, p10 / 100, p90 / 100],
		},
	} satisfies Record<string, RoleShares>;
}

/**
 * Pro mean share of a team's deaths by role, in % (plan 08, K6, #410):
 * Leaguepedia, the 4,756 teams of 2026 of the rating anchors, over the teams
 * with at least one death.
 */
export const DEATH_SHARE: Record<Role, number> = {
	top: 20.25,
	jungle: 21.28,
	mid: 18.68,
	bot: 18.43,
	support: 21.35,
};

/**
 * Pro change of each role's damage share between games of 34 min or more and
 * games under 28 min, in pp (plan 08, #326): Leaguepedia, 1,652 and 896 teams.
 */
export const DAMAGE_BY_LENGTH: Record<Role, number> = {
	top: -1.57,
	jungle: -0.76,
	mid: -0.3,
	bot: 4.08,
	support: -1.45,
};

/**
 * Pro CS per minute (plan 08, K42, #1174): Leaguepedia, 4,756 lines per role
 * of six leagues, `CS × 60 / lengthSeconds`. [mean, P10, P90].
 */
export const CS_PER_MINUTE: Record<Role, readonly [number, number, number]> = {
	top: [8.53, 7.29, 9.74],
	jungle: [7.04, 5.97, 8.11],
	mid: [9.0, 7.78, 10.21],
	bot: [9.95, 8.78, 11.11],
	support: [1.09, 0.78, 1.42],
};

/**
 * Pro gold at the end of a game (plan 08, K16): Leaguepedia, 2,378 games of six
 * leagues; the 781 that last 30–34 min give the total and the winner's lead.
 * [P10, P50, P90]; the share of winners that end behind in gold was 0.8 %.
 */
export const PRO_GOLD = {
	total: [115_698, 123_359, 131_639],
	lead: [5896, 10_557, 14_954],
} as const;

/**
 * Pro K20 margin 2 by span of the fight, in % (plan 38 §3, the 1,721 timelines
 * of 2026): 10–15, 15–20, 20–25, 25–30, 30–35 and 35+ minutes.
 */
export const K20_MARGIN2_SPANS = [
	[10, 30.9],
	[15, 64.2],
	[20, 75.5],
	[25, 78],
	[30, 76.4],
	[35, 72.4],
] as const;

/**
 * Blue's edge in each pit's objectives, in pp (plan 08, K43, #363):
 * Leaguepedia `ScoreboardGames`, 2,396 games of 2026 in the six leagues. Half
 * the gap of the winner's share of them when blue wins and when red wins, so
 * the stronger team's choice of side cancels out. Negative favours red.
 */
export const PIT_SIDE_PRO = {
	grub: 13.2,
	dragon: -5.2,
	herald: 12.5,
	baron: 0.4,
} as const;

/** Pro mean and P10–P90 of the share of team gold and damage (plan 08). */
export const GOLD_SHARE: Record<Role, readonly [number, number, number]> = {
	top: [20.09, 17.75, 22.52],
	jungle: [20.23, 18.2, 22.39],
	mid: [21.02, 18.8, 23.33],
	bot: [25, 22.42, 27.77],
	support: [13.65, 12.64, 14.71],
};
export const DAMAGE_SHARE: Record<Role, readonly [number, number, number]> = {
	top: [22.56, 14.69, 30.54],
	jungle: [16.72, 10.84, 23.3],
	mid: [24.7, 17.55, 32.31],
	bot: [28.12, 20.03, 36.5],
	support: [7.9, 4.62, 11.93],
};
/**
 * Pro vision score per 30 minutes (plan 08, K17): Leaguepedia, 4,756 lines of
 * six leagues, `VisionScore × 1800 / lengthSeconds`. [mean, P10, P90].
 */
export const VISION_30: Record<Role, readonly [number, number, number]> = {
	top: [40.3, 28.9, 52.3],
	jungle: [54.2, 39.9, 69.2],
	mid: [40.3, 27.8, 53.3],
	bot: [40.4, 27.1, 54.5],
	support: [126.6, 103, 150.5],
};

const { shutdowns, aces, streaks } = timelines.kills;
const SHUTDOWN_GAMES = shutdowns.withBp / 10_000;
/**
 * K25 (#540; user, 22-12): the pros' shutdowns by the simulation's rule, a
 * victim with three kills or more since his last death. Riot's own bounty,
 * the reference until then, pays for gold without a streak (4.6 a game, in
 * 97 % of them). The limits keep that band's tolerance in proportion to the
 * reference: 3.5 to 5.5 around 4.6, and 90 of 97 % of the games.
 */
export const SHUTDOWNS = {
	perGame: {
		pro: shutdowns.per100 / 100,
		min: roundHalfEven(shutdowns.per100 * 35, 46) / 100,
		max: roundHalfEven(shutdowns.per100 * 55, 46) / 100,
	},
	games: { pro: SHUTDOWN_GAMES, min: (SHUTDOWN_GAMES * 90) / 97 },
} as const;

/** The limits of a band `[min, max]` around `was`, in proportion around `pro`. */
const inProportion = (pro: number, was: number, [min, max]: [number, number]) =>
	({ pro, min: (pro * min) / was, max: (pro * max) / was }) as const;
/**
 * K26 and K27 (#1927; user, 22-12): the pros' aces and streaks in the 1,721
 * timelines, by the simulation's rules. The reference until then was a sample
 * of 317 games (0.94 aces, 68 % of games with one; 84 and 43 % with a streak
 * of 5 and 7); its bands keep their proportions around the new values.
 */
export const ACES = {
	perGame: inProportion(aces.total / aces.games, 0.94, [0.7, 1.2]),
	games: inProportion(aces.withBp / 10_000, 0.68, [0.55, 0.8]),
} as const;
export const STREAKS = {
	five: inProportion(streaks.fiveBp / 10_000, 0.84, [0.75, 0.9]),
	seven: inProportion(streaks.sevenBp / 10_000, 0.43, [0.33, 0.5]),
} as const;
