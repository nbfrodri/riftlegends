import {
	LEVEL_STRETCH,
	type PositionMastery,
	ROLES,
	type Role,
} from "@rift-legends/contracts";
import { type Fixed, mul, SCALE, sub } from "../math/fixed";
import { clamp, max, roundHalfEven } from "../math/int";
import { type Attributes, weightedAttributes } from "./level";

export type RoleMasteries = Readonly<Record<Role, number>>;

const FULL_MASTERY = 100;
/** Mastery of a position close to the main one, never played (plan 50, §4). */
const CLOSE_MASTERY = 25;
/** From here a secondary position counts as known (plan 50, U1). */
const KNOWN_MASTERY = 40;
/** At this Versatility the cost would vanish; at 100, the highest, it halves. */
const VERSATILITY_SPAN = 200;

interface PlayedRoles {
	readonly role: Role;
	readonly roles?: readonly PositionMastery[] | undefined;
}

/** The pairs that players change between the most (plan 50, §3). */
const CLOSE_ROLE: Partial<Record<Role, Role>> = {
	top: "mid",
	mid: "top",
	bot: "support",
	support: "bot",
};

/**
 * Mastery of the five positions as the content gives it (plan 50, R1).
 * A player without `roles`, as in older careers, only has the main one.
 */
export function roleMastery({
	role: main,
	roles = [],
}: PlayedRoles): RoleMasteries {
	const masteryOf = (role: Role) => {
		if (role === main) return FULL_MASTERY;
		const known = roles.find((entry) => entry.role === role)?.mastery ?? 0;
		return max(known, CLOSE_ROLE[main] === role ? CLOSE_MASTERY : 0);
	};
	return {
		top: masteryOf("top"),
		jungle: masteryOf("jungle"),
		mid: masteryOf("mid"),
		bot: masteryOf("bot"),
		support: masteryOf("support"),
	};
}

/** The positions the player card shows (U1): the main one, then the best known. */
export function knownPositions(player: PlayedRoles): PositionMastery[] {
	const mastery = roleMastery(player);
	const positionOf = (role: Role) => ({ role, mastery: mastery[role] });
	return [
		positionOf(player.role),
		...ROLES.filter(
			(role) => role !== player.role && mastery[role] >= KNOWN_MASTERY,
		)
			.map(positionOf)
			.sort((a, b) => b.mastery - a.mastery),
	];
}

/**
 * Level the player would have in a position (plan 50, R2), to guide the
 * manager: it leaves out the mastery, and the match does not read it.
 */
export function levelInRole(
	player: {
		readonly role: Role;
		readonly level: number;
		readonly attributes: Attributes;
	},
	role: Role,
): number {
	const target = weightedAttributes(role, player.attributes);
	const main = weightedAttributes(player.role, player.attributes);
	const change = roundHalfEven(
		(target.total * main.weights - main.total * target.weights) *
			LEVEL_STRETCH.numerator,
		target.weights * main.weights * LEVEL_STRETCH.denominator,
	);
	return clamp(player.level + change, 0, 100);
}

function assertWithin(name: string, value: number, highest: number) {
	if (!Number.isSafeInteger(value) || value < 0 || value > highest)
		throw new RangeError(`${name} must be 0..${highest}, got ${value}`);
}

export interface OffRoleCost {
	/** Share taken from the key attributes of the position. */
	readonly cost: Fixed;
	/** They add up to `cost`. */
	readonly causes: {
		readonly mastery: Fixed;
		/** What Versatility gives back: zero or negative. */
		readonly versatility: Fixed;
	};
}

/**
 * Cost of playing a position with little mastery (plan 50, R3 and R4). `max`
 * is the cost with no mastery nor Versatility, which the match calibrates (S1).
 */
export function offRoleCost(input: {
	readonly mastery: number;
	readonly versatility: number;
	readonly max: Fixed;
}): OffRoleCost {
	assertWithin("Mastery", input.mastery, FULL_MASTERY);
	assertWithin("Versatility", input.versatility, 100);
	assertWithin("Maximum cost", input.max, SCALE);
	const missing = input.max * (FULL_MASTERY - input.mastery);
	const mastery = roundHalfEven(missing, FULL_MASTERY) as Fixed;
	// Rounded once from the exact product, so it never breaks the order (R4).
	const cost = roundHalfEven(
		missing * (VERSATILITY_SPAN - input.versatility),
		FULL_MASTERY * VERSATILITY_SPAN,
	) as Fixed;
	return { cost, causes: { mastery, versatility: sub(cost, mastery) } };
}

export interface OffRoleFactor {
	/** What multiplies the key attributes of the position. */
	readonly factor: Fixed;
	/** Zero or negative; with `SCALE` they add up to `factor`. */
	readonly causes: { readonly position: Fixed; readonly champion: Fixed };
}

/** Both off-role costs on the same attributes, each with its cause (plan 50, R5). */
export function combineOffRoleCosts(costs: {
	readonly position: Fixed;
	readonly champion: Fixed;
}): OffRoleFactor {
	assertWithin("Position cost", costs.position, SCALE);
	assertWithin("Champion cost", costs.champion, SCALE);
	const full = SCALE as Fixed;
	const afterPosition = sub(full, costs.position);
	const factor = mul(afterPosition, sub(full, costs.champion));
	return {
		factor,
		causes: {
			position: sub(afterPosition, full),
			champion: sub(factor, afterPosition),
		},
	};
}

/**
 * Main position for the new season (plan 50, R6): the one with the most
 * mastery. A tie keeps the current one, and then follows the order of `ROLES`.
 * Only the preseason may call it. `masteries` are the career's own, where the
 * main position can be below 100 (C8).
 */
export function preseasonMainRole(main: Role, masteries: RoleMasteries): Role {
	return ROLES.reduce<Role>(
		(best, role) => (masteries[role] > masteries[best] ? role : best),
		main,
	);
}
