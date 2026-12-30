import type { AiContent, Role } from "@rift-legends/contracts";
import { indexContent, lineupsOf } from "../content/content-index";
import type { LoadedContent } from "../draft/series";
import { ceilDiv, max, min } from "../math/int";
import type { SeasonContent } from "./handlers";
import type { SeriesRecord } from "./season-records";

// Plan 21, Q1/Q2/Q4. The median of the 174 real pairs is 70.5, the best 75.
// Nine Bo3s give 18 to 27 maps. Use 2.5 maps per series for the estimate.
const PACE = { cap: 75, perMap: 3, shared: 4, mapsPerTwoSeries: 5 };
export const KEY_PAIRS = [
	["top", "jungle"],
	["mid", "jungle"],
	["bot", "support"],
] as const;

type Player = AiContent["players"][number];
type Passports = Pick<Player, "nationality" | "secondNationality">;
export type PairValues = ReadonlyMap<string, number>;

export const pairKey = (a: string, b: string) =>
	JSON.stringify(a < b ? [a, b] : [b, a]);

function rate(a: Passports, b: Passports) {
	const shared = [a.nationality, a.secondNationality].some(
		(code) => code && (code === b.nationality || code === b.secondNationality),
	);
	return shared ? PACE.shared : PACE.perMap;
}

export function afterGames(
	a: Passports,
	b: Passports,
	value: number,
	games: number,
) {
	// Some fictional and older pairs start above today's ceiling.
	return max(value, min(PACE.cap, value + games * rate(a, b)));
}

export const recoveryTarget = (value: number) => min(PACE.cap, value);

export function seriesToRecover(
	a: Passports,
	b: Passports,
	before: number,
	after: number,
) {
	const gap = max(0, recoveryTarget(before) - after);
	return ceilDiv(2 * gap, PACE.mapsPerTwoSeries * rate(a, b));
}

function partners(five: ReadonlyMap<Role, Player> | undefined) {
	return KEY_PAIRS.flatMap(([first, second]) => {
		const a = five?.get(first);
		const b = five?.get(second);
		return a && b ? [{ a, b }] : [];
	});
}

/** Order also defines the six readings in the AI replay, home then away. */
export function lineupPairs(
	five: ReadonlyMap<Role, Player> | undefined,
	pairs: PairValues,
	includeNew = true,
) {
	return partners(five).flatMap(({ a, b }) => {
		const value = pairs.get(pairKey(a.id, b.id));
		if (value === undefined && !includeNew) return [];
		return [{ a: a.id, b: b.id, value: value ?? 0 }];
	});
}

export function careerChemistry(set: SeasonContent): SeasonContent {
	const pairs = new Map<string, number>();
	for (const { chemistry } of set.match.teams)
		for (const { a, b, value } of chemistry) pairs.set(pairKey(a, b), value);
	return withPairs(set, pairs);
}

function withPairs(set: SeasonContent, pairs: PairValues): SeasonContent {
	const { rosters } = indexContent(set.content);
	const teams = set.match.teams.map((team) => ({
		...team,
		// In older copies a missing pair did not count in the average.
		chemistry: lineupPairs(rosters.get(team.id), pairs).filter(
			({ a, b }) =>
				pairs.has(pairKey(a, b)) ||
				team.chemistry.some((pair) => pair.a === a && pair.b === b),
		),
	}));
	return {
		...set,
		pairs,
		roster: { original: set, ...set.roster },
		match: { ...set.match, teams },
	};
}

/** One lineup per series. Old records have no cut and earn no maps. */
export function afterSeries(
	set: SeasonContent,
	records: Iterable<SeriesRecord>,
	previous = set.pairs,
): SeasonContent {
	if (!previous) return set;
	const original = set.roster?.original ?? set;
	const players = new Map(original.content.players.map((p) => [p.id, p]));
	const pairs = new Map(previous);
	for (const record of records) {
		if (!record.pairValues) continue;
		const starters = record.games[0]?.lines.flatMap(({ player, team }) => {
			const p = players.get(player);
			return p ? [{ ...p, team }] : [];
		});
		for (const five of lineupsOf(starters ?? []).values()) {
			for (const { a, b } of partners(five)) {
				const key = pairKey(a.id, b.id);
				const value = pairs.get(key) ?? 0;
				pairs.set(key, afterGames(a, b, value, record.games.length));
			}
		}
	}
	return withPairs(set, pairs);
}

/** A missing value in an old lineup differs from an explicit zero. */
export function readings(set: SeasonContent, team: string) {
	const five = indexContent(set.content).rosters.get(team);
	const played = set.match.teams.find(({ id }) => id === team)?.chemistry;
	return partners(five).map(
		({ a, b }) =>
			played?.find((p) => p.a === a.id && p.b === b.id)?.value ?? -1,
	);
}

/** Restore the recorded inputs even when only the closed series is available. */
export function replayPairs(
	set: LoadedContent,
	record: SeriesRecord,
	values: readonly number[],
) {
	const { rosters } = indexContent(set.content);
	const teams = set.match.teams.map((team) => {
		const side = record.teams.indexOf(team.id);
		if (side < 0) return team;
		const chemistry = partners(rosters.get(team.id)).map(({ a, b }, i) => ({
			a: a.id,
			b: b.id,
			value: values[side * KEY_PAIRS.length + i] ?? 0,
		}));
		return { ...team, chemistry: chemistry.filter((p) => p.value >= 0) };
	});
	return { ...set, match: { ...set.match, teams } };
}
