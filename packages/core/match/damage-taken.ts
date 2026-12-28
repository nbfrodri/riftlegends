import { ROLES, type Role } from "@rift-legends/contracts";
import { SCALE } from "../math";
import { idiv, roundHalfEven } from "../math/int";
import type { ChampionKind } from "./champion-kind";
import { split } from "./economy";

/**
 * Damage taken of a game (plan 42, S7 and K60, #1332), estimated like the
 * damage dealt: nothing in the simulation reads it. Every number is a fit or a
 * mean of the 1,703 timelines of 2026 matched to their scoreboard (3,406
 * teams; `totalDamageTaken` of the last frame).
 */

/** Mean, P10 and P90 of the share of the team's damage taken, per 10,000. */
type Share = readonly [mean: number, p10: number, p90: number];

interface ProTaken {
	readonly all: Share;
	/** Only the kinds with 100 pro lines or more in the role. */
	readonly kinds: Readonly<Partial<Record<ChampionKind, Share>>>;
}

export const PRO_TAKEN: Readonly<Record<Role, ProTaken>> = {
	top: {
		all: [2428, 1725, 3159],
		kinds: {
			tank: [2701, 2127, 3290],
			carry: [1883, 1533, 2300],
			engage: [2107, 1609, 2660],
			mage: [2332, 1814, 2925],
			assassin: [2521, 1791, 3251],
		},
	},
	jungle: {
		all: [2775, 2189, 3407],
		kinds: {
			tank: [2781, 2193, 3448],
			engage: [2567, 2104, 3028],
			assassin: [2863, 2256, 3456],
		},
	},
	mid: {
		all: [1813, 1268, 2386],
		kinds: {
			tank: [2237, 1817, 2653],
			carry: [1843, 1373, 2323],
			engage: [1541, 1183, 1937],
			mage: [1802, 1227, 2396],
			assassin: [2170, 1598, 2748],
		},
	},
	bot: {
		all: [1568, 1150, 2018],
		kinds: { carry: [1570, 1156, 2018] },
	},
	support: {
		all: [1417, 913, 1934],
		kinds: {
			enchanter: [1210, 753, 1704],
			tank: [1690, 1265, 2100],
			engage: [1223, 813, 1615],
			mage: [1414, 983, 1845],
			assassin: [1676, 1294, 2065],
		},
	},
};

/**
 * What a team takes: 16.69 a second (minions, monsters and towers) and 93.2 %
 * of what its rival deals to champions, which carries the kills and the
 * fights. Least squares, R² 0.95; 80 % of the teams are within 9 % of it.
 */
const PER_100_SECONDS = 1669;
const OF_DEALT = 9320;

/**
 * How a player's share moves with his share of the team's deaths over the pro
 * mean of his role, per 10,000 (least squares by role): dying costs a carry
 * much more than a jungler, who already takes the monsters'.
 */
const ON_DEATHS: Readonly<
	Record<Role, { readonly mean: number; readonly slope: number }>
> = {
	top: { mean: 2057, slope: 2833 },
	jungle: { mean: 2135, slope: 1921 },
	mid: { mean: 1913, slope: 5587 },
	bot: { mean: 1803, slope: 5866 },
	support: { mean: 2092, slope: 6901 },
};

/**
 * What each player of a team takes, in `ROLES` order: the team's total by the
 * pro share of each role and kind, more for who died more of its `deaths`.
 * `dealt` is the rival's damage to champions.
 */
export function damageTaken(
	kinds: Readonly<Record<Role, ChampionKind | null>>,
	deaths: readonly number[],
	dealt: number,
	seconds: number,
): number[] {
	const total = roundHalfEven(
		PER_100_SECONDS * 100 * seconds + OF_DEALT * dealt,
		SCALE,
	);
	const fallen = deaths.reduce((sum, n) => sum + n, 0);
	const weights = ROLES.map((role, i) => {
		const pro = PRO_TAKEN[role];
		const kind = kinds[role];
		const [share] = (kind && pro.kinds[kind]) ?? pro.all;
		if (fallen === 0) return share * SCALE;
		const { mean, slope } = ON_DEATHS[role];
		const over = idiv((deaths[i] ?? 0) * SCALE, fallen) - mean;
		return share * (SCALE + roundHalfEven(slope * over, SCALE));
	});
	return split(total, weights);
}
