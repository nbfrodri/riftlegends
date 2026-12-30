import type {
	ClubDecisionFactor,
	ManagerProfile,
} from "@rift-legends/contracts";

// The weights of each manager profile (plan 52, §4.2), in per cent of the
// user's breakdown: 100, or absent, leaves a line as it is. Data, so the
// calibration of #1766 tunes them. Steady weighs nothing apart.

type Weights = Readonly<Partial<Record<ClubDecisionFactor, number>>>;

const PROFILE_WEIGHTS: Readonly<Record<ManagerProfile, Weights>> = {
	/** Signs without a gap, pays buyouts, spends it all. */
	buyer: { need: 50, level: 125, cost: 50 },
	/** Young players with room to grow; renews them early. */
	youth: { potential: 200, experience: 50, contract: 125 },
	/** Level now and veterans, on short contracts. */
	winNow: { level: 175, experience: 150, potential: 50, contract: 50 },
	/** Cheap renewals, lets the expensive go, keeps money. */
	saver: { cost: 200, level: 75 },
	steady: {},
};

/** The weight of `factor` for `profile`, in per cent. */
export const weightOf = (profile: ManagerProfile, factor: ClubDecisionFactor) =>
	PROFILE_WEIGHTS[profile][factor] ?? 100;

/**
 * From how many points below its squad a position is weak enough to look for
 * someone better (M1): a Buyer does without a real gap, a Saver waits longer.
 */
const WEAK_POINTS: Readonly<Record<ManagerProfile, number>> = {
	buyer: 3,
	youth: 5,
	winNow: 5,
	saver: 7,
	steady: 5,
};

export const weakPointsOf = (profile: ManagerProfile) => WEAK_POINTS[profile];
