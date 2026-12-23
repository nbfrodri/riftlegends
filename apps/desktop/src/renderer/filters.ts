// Helpers shared by the Market (#385) and Database (#443) filters (#662).

import type { PositionMastery, Role } from "@rift-legends/contracts";

/** Both ends included; a missing end is open. */
export type Range = { min?: number; max?: number };

export const inRange = (value: number, { min, max }: Range) =>
	(min === undefined || value >= min) && (max === undefined || value <= max);

/** The role filter of both screens (plan 50, U3). */
export type RoleFilter = {
	/** Empty means every role. */
	roles: readonly Role[];
	/** Also who masters a chosen role without having it as the main one. */
	secondaryRoles: boolean;
};

/** Mastery from which a secondary position passes the role filter. */
export const SECONDARY_MASTERY = 60;

interface Positions {
	readonly role: Role;
	/** The main one first. */
	readonly positions: readonly PositionMastery[];
}

/** The best known of a player's secondary positions that a role filter looks for. */
export const wantedPosition = (
	{ positions }: Pick<Positions, "positions">,
	roles: ReadonlySet<Role>,
) =>
	positions.find(
		({ role, mastery }) => mastery >= SECONDARY_MASTERY && roles.has(role),
	);

export const playsRole = (
	player: Positions,
	roles: ReadonlySet<Role>,
	secondaryRoles: boolean,
) =>
	roles.size === 0 ||
	roles.has(player.role) ||
	(secondaryRoles && wantedPosition(player, roles) !== undefined);

const NO_ROLES: readonly Role[] = [];

/** The roles the filter also looks for among the secondary positions. */
export const wantedRoles = ({ roles, secondaryRoles }: RoleFilter) =>
	secondaryRoles ? roles : NO_ROLES;

/** A list with items, a range with an end or any value but null and false. */
const isActive = (value: unknown) =>
	Array.isArray(value)
		? value.length > 0
		: typeof value === "object" && value !== null
			? Object.values(value).some((end) => end !== undefined)
			: value !== null && value !== false;

/** The filters in use, in the order of `empty` (the order of the panel). */
export const activeKeys = <Filters extends RoleFilter>(
	empty: Filters,
	filters: Filters,
) =>
	(Object.keys(empty) as (keyof Filters)[]).filter(
		(key) =>
			isActive(filters[key]) &&
			// It widens the chosen roles; with none it changes nothing.
			(key !== "secondaryRoles" || filters.roles.length > 0),
	);
