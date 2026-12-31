import type { Personality } from "@rift-legends/contracts";
import type { DraftAction } from "../draft-rules/order";
import { type Fixed, SCALE } from "../math";
import { DIFFICULTY, type Difficulty, type Weights } from "./choose";

export interface Profile {
	readonly weights: Weights;
	/** Fixed multiplier of the difficulty's temperature. */
	readonly temperature: number;
	/** Places added to the difficulty's pool. */
	readonly pool: number;
	/** Fixed multiplier of the difficulty's wildcard chance. */
	readonly wildcard: number;
}

const balanced: Profile = {
	weights: {},
	temperature: SCALE,
	pool: 0,
	wildcard: SCALE,
};

/**
 * Weights every personality shares for the components it does not name.
 * Calibrated against pro drafts (issue #468, `pnpm calibrate`); recalibrated
 * with the pick-order plan and again with the map-side plan (issue #364).
 */
export const BASE_WEIGHTS: Weights = {
	fearlessReserve: 2_500 as Fixed,
	matchup: 2_895 as Fixed,
	synergy: 2_500 as Fixed,
	composition: 2_750 as Fixed,
	identity: 2_632 as Fixed,
	threatBan: 2_500 as Fixed,
	targetBan: 11_000 as Fixed,
	comfort: 12_000 as Fixed,
	firstPick: 8_100 as Fixed,
	lastPick: 3_000 as Fixed,
	flex: 4_875 as Fixed,
	sideObjectives: 2_750 as Fixed,
};

/**
 * What a strong coach weighs differently in its picks (#2256): the base says
 * what the pros pick, these follow what wins the game that is played after.
 * From 9,600 simulated drafts (plan 07): matchups and synergy win more games
 * than the base gives them. Bans keep the base.
 */
export const WINNING_PICKS: Weights = {
	synergy: 4_200 as Fixed,
	matchup: 7_000 as Fixed,
	comfort: 14_000 as Fixed,
};

/** What each personality weighs differently from `BASE_WEIGHTS`. */
export const PROFILE_DEFINITIONS: Record<Personality, Profile> = {
	balanced,
	// One draw policy covers picks and bans. Use DraftSim's pick settings where they differ.
	meta: {
		weights: {
			meta: 20_160 as Fixed,
			comfort: 11_088 as Fixed,
			matchup: 5_443 as Fixed,
		},
		temperature: 4_500,
		pool: -1,
		wildcard: 0,
	},
	comfort: {
		...balanced,
		weights: {
			comfort: 35_000 as Fixed,
			meta: 6_750 as Fixed,
			targetBan: 14_000 as Fixed,
		},
		temperature: 9_000,
		wildcard: 20_000,
	},
	counterpick: {
		...balanced,
		weights: {
			matchup: 18_000 as Fixed,
			targetBan: 15_000 as Fixed,
			threatBan: 13_000 as Fixed,
			lookahead: 15_000 as Fixed,
			meta: 8_500 as Fixed,
		},
		temperature: 8_000,
	},
	pocket: {
		weights: {
			meta: 6_000 as Fixed,
			comfort: 15_000 as Fixed,
			matchup: 8_000 as Fixed,
			targetBan: 7_000 as Fixed,
			threatBan: 7_000 as Fixed,
		},
		temperature: 22_000,
		pool: 3,
		wildcard: 60_000,
	},
	architect: {
		...balanced,
		weights: {
			synergy: 15_200 as Fixed,
			identity: 18_000 as Fixed,
			meta: 9_350 as Fixed,
			matchup: 6_800 as Fixed,
		},
		temperature: 9_000,
	},
	// Lane advantage and skirmish combos stand in for early power and priority.
	early: {
		...balanced,
		weights: { matchup: 17_500 as Fixed, synergy: 15_000 as Fixed },
	},
	// Coverage rewards peel and carry picks. Threat bans protect them from dive.
	scaling: {
		...balanced,
		weights: { composition: 18_000 as Fixed, threatBan: 20_000 as Fixed },
	},
	flex: { ...balanced, weights: { flex: 22_000 as Fixed } },
	"star-ban": {
		...balanced,
		weights: { targetBan: 25_000 as Fixed, meta: 8_000 as Fixed },
	},
	// Target bans deny known comfort. Reserve and lookahead value future options.
	"pool-drain": {
		...balanced,
		weights: {
			targetBan: 20_000 as Fixed,
			fearlessReserve: 20_000 as Fixed,
			lookahead: 16_000 as Fixed,
		},
	},
	// Identity rewards an established splitpush plan. Threat bans can remove engage.
	"side-lane": {
		...balanced,
		weights: { identity: 16_940 as Fixed, threatBan: 16_000 as Fixed },
	},
};

/** A personality's own weights replace the base for the keys it names. */
export const composeWeights = (base: Weights, own: Weights): Weights => ({
	...base,
	...own,
});

export const PROFILES = Object.fromEntries(
	Object.entries(PROFILE_DEFINITIONS).map(([personality, profile]) => [
		personality,
		{ ...profile, weights: composeWeights(BASE_WEIGHTS, profile.weights) },
	]),
) as Record<Personality, Profile>;

/** The weights of a coach in a ban or pick; what its personality names always counts. */
export const weightsFor = (
	personality: Personality,
	difficulty: Difficulty,
	action: DraftAction,
): Weights =>
	action === "pick" && DIFFICULTY[difficulty].readsWins
		? composeWeights(
				composeWeights(BASE_WEIGHTS, WINNING_PICKS),
				PROFILE_DEFINITIONS[personality].weights,
			)
		: PROFILES[personality].weights;
