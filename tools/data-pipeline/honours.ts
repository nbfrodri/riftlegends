import type { Season } from "./career.ts";
import type { CargoRow } from "./client.ts";
import { field, idResolver } from "./normalization.ts";
import { isInternational, isTitlePage, starterGames } from "./scope.ts";

// Plan 16, F3: what a real player won before the career. Leaguepedia is the
// only source; what it does not record is 0 and marked, never guessed.

/** From the most to the least important; titles of a year follow this order. */
const events = ["worlds", "msi", "firstStand", "league"] as const;
type HonourEvent = (typeof events)[number];
export const eventOfLeague = new Map<string, HonourEvent>([
	["World Championship", "worlds"],
	["Mid-Season Invitational", "msi"],
	["First Stand", "firstStand"],
]);

const awardKinds = [
	"leagueMvp",
	"finalsMvp",
	"allPro1",
	"allPro2",
	"allPro3",
] as const;
type AwardKind = (typeof awardKinds)[number];

const mvp = "Most Valuable Player";
/** Leaguepedia writes the same award in several ways. */
const kindOfAward = new Map<string, AwardKind>([
	[mvp, "leagueMvp"],
	["Regular Season MVP", "leagueMvp"],
	["Finals MVP", "finalsMvp"],
	["Final MVP", "finalsMvp"],
	["All Pro Team", "allPro1"],
	["All-Pro Team", "allPro1"],
	["2nd All Pro Team", "allPro2"],
	["2nd All-Pro Team", "allPro2"],
	["3rd All Pro Team", "allPro3"],
	["3rd All-Pro Team", "allPro3"],
]);
export const awardNames = [...kindOfAward.keys()];

interface Honour {
	year: number;
	event: HonourEvent;
	/** Page of the club, the id of its team while it keeps it under a new name. */
	team: string;
}

export interface Honours {
	titles: Honour[];
	lostFinals: Honour[];
	awards: Record<AwardKind, number>;
	/** Seasons with `starterGames` or more in main leagues. */
	starterYears: number;
	/** Awards Leaguepedia does not record for the player: 0, not a known 0. */
	estimated: AwardKind[];
}

interface HonourRows {
	year: number;
	results: readonly CargoRow[];
	awards: readonly CargoRow[];
}

const emptyHonours = (): Honours => ({
	titles: [],
	lostFinals: [],
	awards: { leagueMvp: 0, finalsMvp: 0, allPro1: 0, allPro2: 0, allPro3: 0 },
	starterYears: 0,
	estimated: [],
});

function eventOf(row: CargoRow): HonourEvent | undefined {
	const league = row.League ?? "";
	const page = row.Page ?? "";
	if (!isTitlePage(page) || /coach|analyst/i.test(row.Role ?? ""))
		return undefined;
	const international = eventOfLeague.get(league);
	if (!international) return "league";
	return isInternational(league, page) ? international : undefined;
}

/**
 * Leaguepedia files an MVP under the playoffs both for the final and for the
 * season: it is the season's when the page also names a finals MVP or an
 * ideal team.
 */
export function seasonAwardPages(awards: readonly CargoRow[]) {
	return new Set(
		awards.flatMap((row) =>
			kindOfAward.get(row.Display ?? "") === "leagueMvp" ? [] : [row.Page],
		),
	);
}

export function awardKind(row: CargoRow, seasonPages: ReadonlySet<unknown>) {
	const kind = kindOfAward.get(row.Display ?? "");
	const ofFinal =
		row.Display === mvp &&
		(row.Playoffs === "1" || eventOfLeague.has(row.League ?? "")) &&
		!seasonPages.has(row.Page);
	return ofFinal ? "finalsMvp" : kind;
}

const byImportance = (a: Honour, b: Honour) =>
	a.year - b.year || events.indexOf(a.event) - events.indexOf(b.event);

/** The honours of a row's player, or `undefined` for a stranger. */
type Find = (row: CargoRow) => Honours | undefined;

/** Same page twice: a player listed with two roles, or a repeated award. */
function firstOnPage(find: Find) {
	const seen = new Map<Honours, Set<string>>();
	return (row: CargoRow, fact: string) => {
		const honours = find(row);
		if (!honours) return undefined;
		const facts = seen.get(honours) ?? new Set<string>();
		seen.set(honours, facts);
		const key = `${row.Page}\u0000${fact}`;
		if (facts.has(key)) return undefined;
		facts.add(key);
		return honours;
	};
}

function addResults(
	{ year, results }: HonourRows,
	find: Find,
	resolveTeam: (name: string) => string,
) {
	const first = firstOnPage(find);
	// A player listed with both finalists has one result: the title goes first.
	const titlesFirst = [
		...results.filter(({ Place }) => Place === "1"),
		...results.filter(({ Place }) => Place !== "1"),
	];
	for (const row of titlesFirst) {
		const event = eventOf(row);
		const team = field(row, "Team");
		if (!event || !team) continue;
		const list = row.Place === "1" ? "titles" : "lostFinals";
		first(row, "result")?.[list].push({ year, event, team: resolveTeam(team) });
	}
}

function addAwards(awards: readonly CargoRow[], find: Find) {
	const first = firstOnPage(find);
	const seasonPages = seasonAwardPages(awards);
	for (const row of awards) {
		const kind = awardKind(row, seasonPages);
		const honours = kind && first(row, kind);
		if (honours) honours.awards[kind]++;
	}
}

export const starterYearsOf = (seasons: readonly Season[]) =>
	seasons.filter(({ games }) => games >= starterGames).length;

export const hasHonour = ({ titles, lostFinals, awards }: Honours) =>
	titles.length + lostFinals.length > 0 ||
	awardKinds.some((kind) => awards[kind] > 0);

/**
 * Honours of every player in `ids`; no other name is kept. The years as a
 * starter come from the published seasons (`withHonours`).
 */
export function buildHonours(
	years: readonly HonourRows[],
	ids: readonly string[],
	resolveTeam: (name: string) => string,
): ReadonlyMap<string, Honours> {
	const players = new Map(ids.map((id) => [id, emptyHonours()]));
	const resolve = idResolver(ids);
	const find: Find = ({ Link }) => players.get(resolve(Link ?? "") ?? "");
	for (const data of years) {
		addResults(data, find, resolveTeam);
		addAwards(data.awards, find);
	}
	for (const honours of players.values()) {
		honours.titles.sort(byImportance);
		honours.lostFinals.sort(byImportance);
		honours.estimated = awardKinds.filter((kind) => !honours.awards[kind]);
	}
	return players;
}

const isCount = (value: unknown) =>
	Number.isSafeInteger(value) && Number(value) >= 0;
const isHonour = (value: Honour | null) =>
	isCount(value?.year) &&
	events.some((event) => event === value?.event) &&
	typeof value?.team === "string" &&
	value.team !== "";

/** An international event is won or lost once a year; a league has several. */
function oneResultPerEvent({ titles, lostFinals }: Honours) {
	const results = [...titles, ...lostFinals]
		.filter(({ event }) => event !== "league")
		.map(({ year, event }) => `${year} ${event}`);
	return new Set(results).size === results.length;
}

/** Throws on honours of history.json that are malformed or contradict `seasons`. */
export function validateHonours(honours: Honours, seasons: readonly Season[]) {
	const check = (key: string, valid: boolean) => {
		if (!valid) throw new Error(`Invalid history field: ${key}`);
	};
	for (const key of ["titles", "lostFinals"] as const)
		check(key, Array.isArray(honours?.[key]) && honours[key].every(isHonour));
	check("titles and lostFinals", oneResultPerEvent(honours));
	check("starterYears", honours.starterYears === starterYearsOf(seasons));
	for (const kind of awardKinds) check(kind, isCount(honours.awards?.[kind]));
	const unknown = awardKinds.filter((kind) => !honours.awards[kind]);
	check(
		"estimated",
		JSON.stringify(honours.estimated) === JSON.stringify(unknown),
	);
}
