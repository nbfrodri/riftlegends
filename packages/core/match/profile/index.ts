import type { AiContent, MatchContent } from "@rift-legends/contracts";
import { ROLES, type Role } from "@rift-legends/contracts";
import { type Fixed, mul, SCALE } from "../../math";
import type { MatchCause, MatchCauseKey } from "../cause-keys";
import {
	ATTRIBUTE_FACTORS,
	type Factors,
	type Lineup,
	type PlayerFactors,
	playerFactors,
	teamFactors,
} from "./factors";
import { WEIGHTS, type Weights } from "./weights";

export type { Lineup } from "./factors";

export const PHASES = ["early", "mid", "late"] as const;
export const CONTESTS = [
	"lane",
	"jungle",
	"fight",
	"objective",
	"siege",
] as const;

export type Phase = (typeof PHASES)[number];
export type Contest = (typeof CONTESTS)[number];

export interface Scored {
	readonly total: number;
	/** Points each factor adds; they sum to `total`. */
	readonly causes: readonly MatchCause[];
}

export interface Profile {
	readonly phases: Readonly<Record<Phase, Scored>>;
	readonly contests: Readonly<Record<Contest, Scored>>;
	/** What each player brings to the attribute factors (see `liveCauses`). */
	readonly players: Readonly<Record<Role, PlayerFactors>>;
}

const PERCENT = (SCALE / 100) as Fixed;
/** The middle of an attribute factor, in fixed point: it adds nothing. */
const NEUTRAL = 50 * SCALE;

function score(factors: Factors, weights: Weights): Scored {
	const causes = Object.entries(weights).map(([factor, weight]) => ({
		// "power.early" reads as "power" once it sits in a phase.
		key: (factor.split(".")[0] ?? factor) as MatchCauseKey,
		points: mul(factors[factor] ?? (0 as Fixed), (weight * PERCENT) as Fixed),
	}));
	return { total: causes.reduce((sum, c) => sum + c.points, 0), causes };
}

function profile(
	factors: Factors,
	players: Readonly<Record<Role, PlayerFactors>>,
): Profile {
	const pick = <K extends Contest | Phase>(keys: readonly K[]) =>
		Object.fromEntries(
			keys.map((key) => [key, score(factors, WEIGHTS[key])]),
		) as Record<K, Scored>;
	return { phases: pick(PHASES), contests: pick(CONTESTS), players };
}

/** Share of `key` in a contest or phase, per 10,000 of its points; 0 where it does not count. */
export const shareOf = (part: Contest | Phase, key: MatchCauseKey) =>
	(((WEIGHTS[part] as Weights)[key] ?? 0) * PERCENT) as Fixed;

const staticOf = new WeakMap<Scored, readonly MatchCause[]>();

/** The causes of a profile part that do not depend on who is up. */
export function staticCauses(scored: Scored): readonly MatchCause[] {
	let causes = staticOf.get(scored);
	if (!causes) {
		causes = scored.causes.filter(({ key }) => !ATTRIBUTE_FACTORS.has(key));
		staticOf.set(scored, causes);
	}
	return causes;
}

type Terms = Record<
	Contest | Phase,
	readonly { key: MatchCauseKey; share: Fixed }[]
>;

/** The attribute factors of each part, in the order of `WEIGHTS`, with their share. */
const LIVE_TERMS = Object.fromEntries(
	Object.entries(WEIGHTS).map(([part, weights]) => [
		part,
		Object.entries(weights).flatMap(([factor, weight]) => {
			const key = (factor.split(".")[0] ?? factor) as MatchCauseKey;
			return ATTRIBUTE_FACTORS.has(key)
				? [{ key, share: (weight * PERCENT) as Fixed }]
				: [];
		}),
	]),
) as unknown as Terms;

/**
 * The same terms in a small fight: the whole share of teamfight goes to
 * skirmishing, in the contest and in the phase (plan 34, #908).
 */
const SMALL_TERMS = Object.fromEntries(
	Object.entries(LIVE_TERMS).map(([part, terms]) => [
		part,
		terms.map(({ key, share }) => ({
			key: key === "teamfight" ? ("skirmishing" as const) : key,
			share,
		})),
	]),
) as unknown as Terms;

/**
 * The attribute causes of a contest or phase for the players that are up, with
 * `weights` per 10,000 by role: each factor is the weighted mean of the living
 * minus 50, so a player who is down adds nothing and never more than he is
 * worth (the values are never negative). With all five up and equal weights it
 * is the team average of the full profile (plan 08, #529).
 */
export function liveCauses(
	profile: Profile,
	part: Contest | Phase,
	weights: Readonly<Record<Role, number>>,
	up: readonly Role[],
	/** A small fight: skirmishing counts instead of teamfight (#908). */
	small = false,
): readonly MatchCause[] {
	// A profile, its weights and who is up give the same causes every time.
	let byWeights = liveOf.get(profile);
	if (!byWeights) {
		byWeights = new WeakMap();
		liveOf.set(profile, byWeights);
	}
	let byPart = byWeights.get(weights);
	if (!byPart) {
		byPart = new Map();
		byWeights.set(weights, byPart);
	}
	let mask = 0;
	for (const role of up) mask |= 1 << ROLES.indexOf(role);
	const key = `${part}:${mask}:${small ? 1 : 0}`;
	let causes = byPart.get(key);
	if (!causes) {
		causes = live(
			profile,
			(small ? SMALL_TERMS : LIVE_TERMS)[part],
			weights,
			up,
		);
		byPart.set(key, causes);
	}
	return causes;
}

const liveOf = new WeakMap<
	Profile,
	WeakMap<object, Map<string, readonly MatchCause[]>>
>();

function live(
	profile: Profile,
	terms: Terms[Contest | Phase],
	weights: Readonly<Record<Role, number>>,
	up: readonly Role[],
): MatchCause[] {
	// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
	return terms.map(({ key, share }) => {
		let value: number;
		if (key === "jungler") {
			// A contest that does not count the jungler (a lane) keeps his factor.
			value =
				up.includes("jungle") || weights.jungle === 0
					? (profile.players.jungle.jungler ?? 0)
					: 0;
		} else {
			value = 0;
			for (const role of ROLES) {
				if (up.includes(role)) {
					value += weights[role] * (profile.players[role][key] ?? 0);
				} else if (key === "matchupKnowledge") {
					// A player who is down has no matchup to know: 50 adds nothing,
					// and `numbers` already counts him (#906).
					value += weights[role] * NEUTRAL;
				}
			}
			value = (value - (value % SCALE)) / SCALE;
		}
		return { key, points: mul((value - NEUTRAL) as Fixed, share) };
	});
}

/** Strength of each team by phase and contest, with its breakdown (F1–F5). */
export function profiles(
	draft: AiContent,
	match: MatchContent,
	us: Lineup,
	them: Lineup,
): { us: Profile; them: Profile } {
	return {
		us: profile(
			teamFactors(draft, match, us, them),
			playerFactors(draft, match, us, them),
		),
		them: profile(
			teamFactors(draft, match, them, us),
			playerFactors(draft, match, them, us),
		),
	};
}

/** The totals `match.started` records. */
export function summarize({ phases, contests }: Profile) {
	const totals = <K extends string>(scored: Readonly<Record<K, Scored>>) =>
		Object.fromEntries(
			Object.entries<Scored>(scored).map(([key, s]) => [key, s.total]),
		) as Record<K, number>;
	return { phases: totals(phases), contests: totals(contests) };
}
