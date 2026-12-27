import type { MatchContent, Role, Side } from "@rift-legends/contracts";
import { ROLES } from "@rift-legends/contracts";
import { min } from "../math";
import { aliveRoles } from "./player-state";
import type { Contest } from "./profile";
import type { Lane, MatchState } from "./state";

/** How much each role counts in a contest: per 10,000, in `rules.presence`. */
export type Weights = Readonly<Record<Role, number>>;

/**
 * Points of the cause `numbers` when one side has all the presence of a
 * contest and the other none. Balance constants, tuned for K19: the side with
 * fewer players up takes a baron, an inhibitor or a tower at most 10 % of the
 * time (plan 08, #529).
 */
const NUMBERS_POINTS: Readonly<Record<Contest, number>> = {
	lane: 10_000_000,
	jungle: 20_000_000,
	fight: 80_000_000,
	objective: 30_000_000,
	siege: 10_000_000,
};

/** What one player up of `weight` is worth in `contest`, as `numbers` counts him. */
export const playerPoints = (contest: Contest, weight: number) => {
	const scaled = NUMBERS_POINTS[contest] * weight;
	return (scaled - (scaled % 10_000)) / 10_000;
};

/** The weights a contest counts its players by; a lane counts its own two. */
export const weightsOf = (
	rules: MatchContent["rules"],
	contest: Contest,
	lane: Lane = "top",
): Weights =>
	contest === "lane" ? rules.presence.lane[lane] : rules.presence[contest];

/** Sum of the weights of the roles that are up, from 0 to 10,000. */
export const presenceOf = (weights: Weights, up: readonly Role[]) =>
	up.reduce((sum, role) => sum + weights[role], 0);

/** Who is up on each side in a contest at `second` of the game. */
export const upAt = (state: MatchState, second: number) =>
	({
		blue: aliveRoles(state, "blue", second),
		red: aliveRoles(state, "red", second),
	}) satisfies Record<Side, readonly Role[]>;

/**
 * The first second after `second` at which one of `side`, who are all in a kill
 * or dead, is out of it alive (#2073); or none if they are all dead.
 */
export const freeAt = (state: MatchState, side: Side, second: number) =>
	ROLES.map((role) => state[side].players[role].busyUntil)
		.filter((out, index) => {
			const role = ROLES[index] as Role;
			return out > second && aliveRoles(state, side, out).includes(role);
		})
		.reduce<number | undefined>(
			(first, out) => min(first ?? out, out),
			undefined,
		);

/** The roles of a side that were down, in role order. */
export const downOf = (up: readonly Role[]) =>
	ROLES.filter((role) => !up.includes(role));

/** Points of `numbers` for blue: its presence over red's, in the contest's points. */
export const numbersPoints = (contest: Contest, blue: number, red: number) => {
	const scaled = NUMBERS_POINTS[contest] * (blue - red);
	// Whole division toward zero, so that mirrored sides give mirrored points.
	return (scaled - (scaled % 10_000)) / 10_000;
};

/**
 * Players up on the shorter side of a fight at or below which it is small:
 * skirmishing counts instead of teamfight (decision 2 of plan 34, #908).
 */
const SMALL_FIGHT = 3;
/**
 * Second of the game (20:00) before which a fight in a jungle quadrant is
 * small too, whoever is up (decision 2 of plan 34, approved on 09-12).
 */
export const JUNGLE_SMALL_UNTIL = 20 * 60;

/**
 * Whether a contest is a small fight: 3 or fewer up on the shorter side, or a
 * fight in the jungle before 20:00. A rule on the state, with no roll.
 */
export const smallFight = (
	contest: Contest,
	up: Readonly<Record<Side, readonly Role[]>>,
	at: number,
	zone?: string,
) =>
	contest === "fight" &&
	(min(up.blue.length, up.red.length) <= SMALL_FIGHT ||
		(zone?.startsWith("jungle-") === true && at < JUNGLE_SMALL_UNTIL));
