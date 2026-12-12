import { ROLES, type Role } from "@rift-legends/contracts";
import { type Fixed, mul, SCALE } from "../math";
import { int } from "../rng/helpers";
import type { Rng } from "../rng/streams";
import type { Weights } from "./presence";

// The form of the day (F10): one roll for the team and one for each player,
// widened or narrowed by his consistency. A player's roll counts in a contest
// by his weight while he is up (plan 08, #762 decision 5, #770).

/**
 * Range of each player's roll at normal consistency, in points: in his own
 * lane a player's day spans what the whole team's did before #770.
 */
export const PLAYER_FORM = 600_000;
/**
 * Range of the team's roll, in points. With five equal weights a contest gets
 * a fifth of the players' variance, so the team keeps the other four fifths
 * and a fight varies as much as before: 600,000 × √0.8 (K1, K4).
 */
export const TEAM_FORM = 537_000;

export interface Form {
	readonly team: number;
	/** Each player's roll, already scaled by his consistency. */
	readonly players: Readonly<Record<Role, number>>;
}

/**
 * Draws a side's form: the team's roll first, then each player's in role
 * order. `variance` is each player's, per 10,000 (10,000 is normal).
 */
export function rollForm(
	rng: Rng,
	variance?: Readonly<Record<Role, number>>,
): Form {
	const team = int(rng, -TEAM_FORM, TEAM_FORM);
	const players = Object.fromEntries(
		ROLES.map((role) => [
			role,
			mul(
				int(rng, -PLAYER_FORM, PLAYER_FORM) as Fixed,
				(variance?.[role] ?? SCALE) as Fixed,
			) as number,
		]),
	) as Record<Role, number>;
	return { team, players };
}

/** The form a side brings to a contest: the team's and each living player's by his weight. */
export function formIn(
	form: Form,
	weights: Weights,
	up: readonly Role[],
): number {
	// The weights are per 10,000, so one rounding gives the weighted sum.
	let sum = 0;
	for (const role of up) sum += weights[role] * form.players[role];
	return form.team + mul(sum as Fixed, 1 as Fixed);
}
