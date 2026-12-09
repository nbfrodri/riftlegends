import type { Role } from "@rift-legends/contracts";

// Pro values of plan 08 the calibration reads, shared by its tests and by the
// report of `pnpm calibrate:match` (#1114).

/** Pro bands of plan 08 (Leaguepedia, 4,743 teams): mean, P10 and P90, in %. */
export const KILL_SHARE: Record<Role, readonly [number, number, number]> = {
	top: [18.27, 0, 35.71],
	jungle: [22.63, 0, 42.86],
	mid: [24.91, 4.17, 45.45],
	bot: [29.05, 8.33, 50],
	support: [5.14, 0, 14.29],
};
export const PARTICIPATION: Record<Role, readonly [number, number, number]> = {
	top: [51.84, 27.27, 75],
	jungle: [71.96, 50, 93.33],
	mid: [65.01, 42.86, 86.96],
	bot: [65.45, 41.67, 86.67],
	support: [73.99, 50, 94.44],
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
 * Blue's edge in each pit's objectives, in pp (plan 08, K47, #363):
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
