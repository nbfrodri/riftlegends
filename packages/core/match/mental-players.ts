import {
	type MentalCause,
	ROLES,
	type Role,
	type Side,
	type StruggleCause,
} from "@rift-legends/contracts";
import { type Fixed, mul, SCALE } from "../math";
import type { MatchCause } from "./cause-keys";
import type { MentalEdge, PlayerMental } from "./mental";
import type { Weights } from "./presence";
import type { Profile } from "./profile";

/**
 * Points a living player's own mental or communication has to take from a
 * contest for the event to say he struggled: about 2 points of an attribute.
 * A balance constant (plan 08, #767, #768).
 */
const STRUGGLE_POINTS = 20_000;

/** A living player whose mental or communication took the most from a contest, and why. */
export interface Struggle {
	readonly role: Role;
	readonly cause: StruggleCause;
}

export interface LivingMental {
	readonly causes: readonly MatchCause[];
	/** In role order. */
	readonly struggled: readonly Struggle[];
	/** Points the mental of each listed player took, the cause's. */
	readonly taken: ReadonlyMap<Role, number>;
}

const NONE: LivingMental = { causes: [], struggled: [], taken: new Map() };

const cache = new WeakMap<
	PlayerMental,
	WeakMap<Weights, Map<number, LivingMental>>
>();

/**
 * The per-player mental causes of a side in a contest, with the rule of the
 * living of #529: each cause is the weighted mean of the players up minus its
 * centre, so a player who is down adds nothing and never more than he is worth
 * (the values are never negative). With all five up and the same value it is
 * the old team average (plan 08, #767).
 */
export function livingMental(
	mental: MentalEdge | null,
	weights: Weights,
	up: readonly Role[],
): LivingMental {
	const players = mental?.players;
	if (!players) return NONE;
	// The same values, weights and players up give the same causes every time.
	let byWeights = cache.get(players);
	if (!byWeights) {
		byWeights = new WeakMap();
		cache.set(players, byWeights);
	}
	let byMask = byWeights.get(weights);
	if (!byMask) {
		byMask = new Map();
		byWeights.set(weights, byMask);
	}
	let mask = 0;
	for (const role of up) mask |= 1 << ROLES.indexOf(role);
	let living = byMask.get(mask);
	if (!living) {
		living = compute(players, weights, up);
		byMask.set(mask, living);
	}
	return living;
}

function compute(
	players: PlayerMental,
	weights: Weights,
	up: readonly Role[],
): LivingMental {
	const worst = new Map<Role, { cause: MentalCause; points: number }>();
	const causes = players.terms.map(({ key, share, centre }) => {
		// The weights add up to 10,000, so the sum is the mean in fixed point.
		let sum = 0;
		for (const role of ROLES) {
			const alive = up.includes(role);
			const own =
				weights[role] * ((alive ? players.values[role][key] : 0) - centre);
			sum += own;
			if (!alive || weights[role] === 0) continue;
			const points = mul(own as Fixed, share as Fixed);
			if (
				points < -STRUGGLE_POINTS &&
				points < (worst.get(role)?.points ?? 0)
			) {
				worst.set(role, { cause: key, points });
			}
		}
		return { key, points: mul(sum as Fixed, share as Fixed) };
	});
	const struggled = ROLES.flatMap((role) => {
		const found = worst.get(role);
		return found ? [{ role, cause: found.cause }] : [];
	});
	const taken = new Map([...worst].map(([role, { points }]) => [role, points]));
	return { causes, struggled, taken };
}

/**
 * Who of a side struggled in a contest: the living players whose own mental or
 * communication took more than the threshold, each with the cause that took
 * the most. Communication counts by `share`, the contest's and the phase's
 * (#767, #768).
 */
export function struggles(
	mind: LivingMental,
	players: Profile["players"],
	share: Fixed,
	weights: Weights,
	up: readonly Role[],
): readonly Struggle[] {
	let talked: Set<Role> | undefined;
	for (const role of ROLES) {
		if (share === 0 || weights[role] === 0 || !up.includes(role)) continue;
		// Communication is a whole attribute value, so the division is exact.
		const value = (players[role].communication ?? 0) / SCALE - 50;
		const points = mul((weights[role] * value) as Fixed, share);
		if (points < -STRUGGLE_POINTS && points < (mind.taken.get(role) ?? 0)) {
			talked ??= new Set();
			talked.add(role);
		}
	}
	if (!talked) return mind.struggled;
	const coordinated = talked;
	return ROLES.flatMap((role) =>
		coordinated.has(role)
			? [{ role, cause: "communication" as const }]
			: mind.struggled.filter((s) => s.role === role),
	);
}

/** Who struggled on each side, or nothing when nobody did (#767). */
export function struggledIn(
	blue: readonly Struggle[],
	red: readonly Struggle[],
): Record<Side, Struggle[]> | undefined {
	return blue.length + red.length > 0
		? { blue: [...blue], red: [...red] }
		: undefined;
}
