import type { DatabasePlayer } from "./database/database-filters";
import {
	activeKeys,
	inRange,
	playsRole,
	type Range,
	type RoleFilter,
} from "./filters";
import {
	type ListedTerms,
	type MarketRow,
	type MarketTerms,
	valueCentre,
} from "./market-rows";
import { playerAge } from "./player-age";

// Market filters (#385) over the players of the content (#719). They all
// combine: a player must pass every filter in use. Presets only set these
// filters, so the panel sections always show what a preset did. Status, value
// and contract are only for a career (plan 17, J2 and J4): the content does not
// bring them.

export type MarketFilters = RoleFilter & {
	/** Set by the shortcuts; nobody is both. */
	status: Exclude<MarketTerms["status"], "club"> | null;
	/** Age on the game date; an unknown age fails it once it is in use. */
	age: Range;
	rating: Range;
	/** The centre of the value, in dollars. */
	value: Range;
	/** The season the contract ends. */
	until: number | null;
	league: string | null;
	/** A team id. */
	team: string | null;
};

export type FilterKey = keyof MarketFilters;

export const EMPTY_FILTERS: MarketFilters = {
	status: null,
	roles: [],
	secondaryRoles: false,
	age: {},
	rating: {},
	value: {},
	until: null,
	league: null,
	team: null,
};

const isOpen = ({ min, max }: Range) => min === undefined && max === undefined;

/** Whom the filters both lists have can tell apart. */
type Listed = Pick<
	DatabasePlayer,
	"birthDate" | "level" | "team" | "league"
> & { readonly market?: ListedTerms };

const ageInRange = (player: Listed, range: Range, date?: string) => {
	if (isOpen(range)) return true;
	const age = playerAge(player.birthDate, date);
	return age !== undefined && inRange(age, range);
};

/** Whether the market's terms pass; without terms, only with no such filter. */
function termsPass(
	{ market }: Listed,
	{ status, value, until }: MarketFilters,
) {
	if (status === null && until === null && isOpen(value)) return true;
	if (!market) return false;
	return (
		(status === null || market.status === status) &&
		(until === null || market.contract?.untilSeason === until) &&
		(isOpen(value) || inRange(valueCentre(market.value), value))
	);
}

const isListed = (person: Listed, filters: MarketFilters, date?: string) =>
	ageInRange(person, filters.age, date) &&
	inRange(person.level, filters.rating) &&
	(filters.league === null || person.league === filters.league) &&
	(filters.team === null || person.team === filters.team) &&
	termsPass(person, filters);

/** The staff has no positions: its post is not a filter (plan 29, U1). */
export const filterStaff = <Member extends Listed>(
	staff: readonly Member[],
	filters: MarketFilters,
	date?: string,
) => staff.filter((member) => isListed(member, filters, date));

/** Ages count from `date`, the game date (plan 14, K3). */
export function filterPlayers(
	players: readonly MarketRow[],
	filters: MarketFilters,
	date?: string,
): readonly MarketRow[] {
	if (activeFilterKeys(filters).length === 0) return players;
	const roles = new Set(filters.roles);
	return players.filter(
		(player) =>
			playsRole(player, roles, filters.secondaryRoles) &&
			isListed(player, filters, date),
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

const CAREER_PRESETS = ["free", "expiring", "listed"] as const;
/** Nobody puts their staff up for sale. */
export const STAFF_PRESETS = ["free", "expiring"] as const;
const CONTENT_PRESETS = ["young", "top"] as const;
export type Preset =
	(typeof CAREER_PRESETS)[number] | (typeof CONTENT_PRESETS)[number];

/** Those the players can answer: `season` is the one a career plays. */
export const presetsFor = ({
	ages,
	season,
}: {
	/** Whether any age is known. */
	ages: boolean;
	season?: number | undefined;
}): readonly Preset[] => [
	...(season === undefined ? [] : CAREER_PRESETS),
	...CONTENT_PRESETS.filter((preset) => ages || preset !== "young"),
];

const YOUNG_MAX_AGE = 21;
const TOP_MIN_RATING = 80;

type PresetRule = {
	on: (filters: MarketFilters, season?: number) => boolean;
	set: (filters: MarketFilters, season?: number) => MarketFilters;
	unset: (filters: MarketFilters) => MarketFilters;
};

const statusRule = (status: "free" | "listed"): PresetRule => ({
	on: (f) => f.status === status,
	set: (f) => ({ ...f, status }),
	unset: (f) => ({ ...f, status: null }),
});

const RULES: Record<Preset, PresetRule> = {
	free: statusRule("free"),
	listed: statusRule("listed"),
	expiring: {
		on: (f, season) => f.until !== null && f.until === season,
		set: (f, season) => ({ ...f, until: season ?? null }),
		unset: (f) => ({ ...f, until: null }),
	},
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

export const isPresetOn = (
	filters: MarketFilters,
	preset: Preset,
	season?: number,
) => RULES[preset].on(filters, season);

export const togglePreset = (
	filters: MarketFilters,
	preset: Preset,
	season?: number,
) =>
	RULES[preset].on(filters, season)
		? RULES[preset].unset(filters)
		: RULES[preset].set(filters, season);
