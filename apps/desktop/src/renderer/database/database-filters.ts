import type { ContentDatabase } from "@rift-legends/contracts";
import {
	activeKeys,
	inRange,
	playsRole,
	type Range,
	type RoleFilter,
} from "../filters";

// Filters of the database players (#443), in the style of the market (#385):
// they all combine, and presets only set them.

export type DatabasePlayer = ContentDatabase["players"][number] & {
	teamName: string;
	league?: string;
	region?: string;
};

/** Every player with the name, league and region of their team. */
export function databasePlayers(
	database: ContentDatabase,
): readonly DatabasePlayer[] {
	const teams = new Map(database.teams.map((team) => [team.id, team]));
	return database.players.map((player) => {
		const team = player.team === null ? undefined : teams.get(player.team);
		return {
			...player,
			teamName: team?.name ?? player.team ?? "",
			...(team?.league && { league: team.league }),
			...(team?.region && { region: team.region }),
		};
	});
}

export type DatabaseFilters = RoleFilter & {
	rating: Range;
	league: string | null;
	team: string | null;
	nationality: string | null;
	status: "starter" | "sub" | null;
};

export type DatabaseFilterKey = keyof DatabaseFilters;

export const EMPTY_DATABASE_FILTERS: DatabaseFilters = {
	roles: [],
	secondaryRoles: false,
	rating: {},
	league: null,
	team: null,
	nationality: null,
	status: null,
};

/** The filters in use, in the order of the panel. */
export const activeDatabaseFilters = (filters: DatabaseFilters) =>
	activeKeys(EMPTY_DATABASE_FILTERS, filters);

export function filterDatabasePlayers(
	players: readonly DatabasePlayer[],
	filters: DatabaseFilters,
): readonly DatabasePlayer[] {
	if (activeDatabaseFilters(filters).length === 0) return players;
	const roles = new Set(filters.roles);
	const { league, team, nationality, status } = filters;
	return players.filter(
		(player) =>
			playsRole(player, roles, filters.secondaryRoles) &&
			inRange(player.level, filters.rating) &&
			(league === null || player.league === league) &&
			(team === null || player.team === team) &&
			(nationality === null || player.nationality === nationality) &&
			(status === null ||
				(player.team !== null && player.sub === (status === "sub"))),
	);
}

export const DATABASE_PRESETS = ["top", "starters"] as const;
export type DatabasePreset = (typeof DATABASE_PRESETS)[number];

const TOP_MIN_RATING = 80;

const RULES: Record<
	DatabasePreset,
	{
		on: (f: DatabaseFilters) => boolean;
		set: (f: DatabaseFilters) => DatabaseFilters;
		unset: (f: DatabaseFilters) => DatabaseFilters;
	}
> = {
	top: {
		on: (f) => f.rating.min === TOP_MIN_RATING,
		set: (f) => ({ ...f, rating: { ...f.rating, min: TOP_MIN_RATING } }),
		unset: (f) => {
			const { min: _, ...rest } = f.rating;
			return { ...f, rating: rest };
		},
	},
	starters: {
		on: (f) => f.status === "starter",
		set: (f) => ({ ...f, status: "starter" }),
		unset: (f) => ({ ...f, status: null }),
	},
};

export const isDatabasePresetOn = (
	filters: DatabaseFilters,
	preset: DatabasePreset,
) => RULES[preset].on(filters);

export const toggleDatabasePreset = (
	filters: DatabaseFilters,
	preset: DatabasePreset,
) =>
	RULES[preset].on(filters)
		? RULES[preset].unset(filters)
		: RULES[preset].set(filters);
