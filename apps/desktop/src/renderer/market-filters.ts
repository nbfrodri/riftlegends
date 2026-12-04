import type { Role } from "@rift-legends/contracts";
import type { DatabasePlayer } from "./database/database-filters";
import { activeKeys, inRange, type Range } from "./filters";
import { playerAge } from "./player-age";

// Market filters (#385) over the players of the content (#719). They all
// combine: a player must pass every filter in use. Presets only set these
// filters, so the panel sections always show what a preset did. Form,
// contract and salary come with the real market (plan 17): the content does
// not bring them.

export type MarketFilters = {
	/** Empty means every role. */
	roles: readonly Role[];
	/** Age on the game date; an unknown age fails it once it is in use. */
	age: Range;
	rating: Range;
	league: string | null;
	/** A team id. */
	team: string | null;
};

export type FilterKey = keyof MarketFilters;

export const EMPTY_FILTERS: MarketFilters = {
	roles: [],
	age: {},
	rating: {},
	league: null,
	team: null,
};

const ageInRange = (player: DatabasePlayer, range: Range, date?: string) => {
	if (range.min === undefined && range.max === undefined) return true;
	const age = playerAge(player.birthDate, date);
	return age !== undefined && inRange(age, range);
};

/** Ages count from `date`, the game date (plan 14, K3). */
export function filterPlayers(
	players: readonly DatabasePlayer[],
	filters: MarketFilters,
	date?: string,
): readonly DatabasePlayer[] {
	if (activeFilterKeys(filters).length === 0) return players;
	const roles = new Set(filters.roles);
	const { league, team } = filters;
	return players.filter(
		(player) =>
			(roles.size === 0 || roles.has(player.role)) &&
			ageInRange(player, filters.age, date) &&
			inRange(player.level, filters.rating) &&
			(league === null || player.league === league) &&
			(team === null || player.team === team),
	);
}

/** The filters in use, in the order of the panel. */
export const activeFilterKeys = (filters: MarketFilters) =>
	activeKeys(EMPTY_FILTERS, filters);

export const clearFilter = (
	filters: MarketFilters,
	key: FilterKey,
): MarketFilters => ({ ...filters, [key]: EMPTY_FILTERS[key] });

/** Sets one end of a range; `undefined` opens it. */
function withEnd(range: Range, end: keyof Range, value?: number): Range {
	const next = { ...range };
	if (value === undefined) delete next[end];
	else next[end] = value;
	return next;
}

// Presets: one click sets a filter, a second click removes it.

export const PRESETS = ["young", "top"] as const;
export type Preset = (typeof PRESETS)[number];

const YOUNG_MAX_AGE = 21;
const TOP_MIN_RATING = 80;

type PresetRule = {
	on: (filters: MarketFilters) => boolean;
	set: (filters: MarketFilters) => MarketFilters;
	unset: (filters: MarketFilters) => MarketFilters;
};

const RULES: Record<Preset, PresetRule> = {
	young: {
		on: (f) => f.age.max === YOUNG_MAX_AGE,
		set: (f) => ({ ...f, age: withEnd(f.age, "max", YOUNG_MAX_AGE) }),
		unset: (f) => ({ ...f, age: withEnd(f.age, "max") }),
	},
	top: {
		on: (f) => f.rating.min === TOP_MIN_RATING,
		set: (f) => ({ ...f, rating: withEnd(f.rating, "min", TOP_MIN_RATING) }),
		unset: (f) => ({ ...f, rating: withEnd(f.rating, "min") }),
	},
};

export const isPresetOn = (filters: MarketFilters, preset: Preset) =>
	RULES[preset].on(filters);

export const togglePreset = (filters: MarketFilters, preset: Preset) =>
	RULES[preset].on(filters)
		? RULES[preset].unset(filters)
		: RULES[preset].set(filters);
