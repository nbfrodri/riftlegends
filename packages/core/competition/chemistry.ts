import type { AiContent, Role } from "@rift-legends/contracts";
import { indexContent, lineupsOf } from "../content/content-index";
import type { LoadedContent } from "../draft/series";
import { ceilDiv, idiv, min } from "../math/int";
import type { SeasonContent } from "./handlers";
import type { SeriesRecord } from "./season-records";

// The chemistry of the key pairs in a career (plan 21, Q1, Q2 and Q4; #1650).
// It is kept in hundredths, as the last points take years of maps.

/** Of a pair that never played together: the lowest of the real data. */
export const NEW_PAIR = 40;
const CAP = 75;
const UNIT = 100;
/** The maps that take a new pair halfway to the cap. */
const HALFWAY = 20;
/** What a map counts, in thirds: more for those who share a nationality. */
const WEIGHT = { apart: 3, compatriots: 4 };
/** To estimate, in half maps: a best of three has 2 or 3. */
const HALF_MAPS_PER_SERIES = 5;

export const KEY_PAIRS = [
	["top", "jungle"],
	["mid", "jungle"],
	["bot", "support"],
] as const;

type Player = AiContent["players"][number];
type Mate = Pick<Player, "nationality">;
/** In hundredths, by `pairKey`. */
export type PairValues = ReadonlyMap<string, number>;

export const pairKey = (a: string, b: string) =>
	JSON.stringify(a < b ? [a, b] : [b, a]);

/** The chemistry of two players, as the match reads it and the user sees it. */
export const pairValue = (pairs: PairValues, a: string, b: string) =>
	idiv(pairs.get(pairKey(a, b)) ?? NEW_PAIR * UNIT, UNIT);

/**
 * `value`, in hundredths, after `maps` together. What a map gives goes with the
 * square of what is missing to the cap, so each one gives less than the last.
 */
export function afterMaps(a: Mate, b: Mate, value: number, maps: number) {
	const shared = a.nationality && a.nationality === b.nationality;
	const weight = shared ? WEIGHT.compatriots : WEIGHT.apart;
	const slowness = (CAP - NEW_PAIR) * UNIT * HALFWAY * WEIGHT.apart;
	let missing = CAP * UNIT - value;
	for (let map = 0; map < maps && missing > 0; map++)
		missing -= min(missing, ceilDiv(missing * missing * weight, slowness));
	// Some fictional pairs start above the cap, and stay there.
	return CAP * UNIT - missing;
}

/** What a new pair can recover of `value`. */
export const recoveryTarget = (value: number) => min(CAP, value);

/** The best of three that take two players from `value` to `target`. */
export function seriesToReach(a: Mate, b: Mate, value: number, target: number) {
	let maps = 0;
	for (let now = value * UNIT; now < target * UNIT; maps++)
		now = afterMaps(a, b, now, 1);
	return ceilDiv(2 * maps, HALF_MAPS_PER_SERIES);
}

function partners(five: ReadonlyMap<Role, Player> | undefined) {
	return KEY_PAIRS.flatMap(([first, second]) => {
		const a = five?.get(first);
		const b = five?.get(second);
		return a && b ? [{ a, b }] : [];
	});
}

/** In the order of the readings of a replay. */
export const lineupPairs = (
	five: ReadonlyMap<Role, Player> | undefined,
	pairs: PairValues,
) =>
	partners(five).map(({ a, b }) => ({
		a: a.id,
		b: b.id,
		value: pairValue(pairs, a.id, b.id),
	}));

export function careerChemistry(set: SeasonContent): SeasonContent {
	const pairs = new Map<string, number>();
	for (const { chemistry } of set.match.teams)
		for (const { a, b, value } of chemistry)
			pairs.set(pairKey(a, b), value * UNIT);
	return withPairs(set, pairs);
}

function withPairs(set: SeasonContent, pairs: PairValues): SeasonContent {
	const { rosters } = indexContent(set.content);
	const teams = set.match.teams.map((team) => ({
		...team,
		chemistry: lineupPairs(rosters.get(team.id), pairs),
	}));
	return {
		...set,
		pairs,
		roster: { original: set, ...set.roster },
		match: { ...set.match, teams },
	};
}

/** One lineup per series. Records of before the growth earn no maps. */
export function afterSeries(
	set: SeasonContent,
	records: Iterable<SeriesRecord>,
	previous = set.pairs,
): SeasonContent {
	if (!previous) return set;
	const original = set.roster?.original ?? set;
	const players = new Map(original.content.players.map((p) => [p.id, p]));
	const pairs = new Map(previous);
	for (const { pairValues, games } of records) {
		if (!pairValues) continue;
		const starters = games[0]?.lines.flatMap(({ player, team }) => {
			const p = players.get(player);
			return p ? [{ ...p, team }] : [];
		});
		for (const five of lineupsOf(starters ?? []).values()) {
			for (const { a, b } of partners(five)) {
				const key = pairKey(a.id, b.id);
				const value = pairs.get(key) ?? NEW_PAIR * UNIT;
				pairs.set(key, afterMaps(a, b, value, games.length));
			}
		}
	}
	return withPairs(set, pairs);
}

/** The chemistry `teams` play a series with, home then away. */
export const readings = (set: SeasonContent, teams: readonly string[]) =>
	teams.flatMap(
		(id) =>
			set.match.teams
				.find((team) => team.id === id)
				?.chemistry.map(({ value }) => value) ?? [],
	);

/** The recorded chemistry, even when only the closed series is available. */
export function replayPairs(
	set: LoadedContent,
	record: SeriesRecord,
	values: readonly number[],
) {
	const { rosters } = indexContent(set.content);
	const teams = set.match.teams.map((team) => {
		const side = record.teams.indexOf(team.id);
		if (side < 0) return team;
		const own = values.slice(side * KEY_PAIRS.length);
		const chemistry = partners(rosters.get(team.id)).flatMap(({ a, b }, i) => {
			const value = own[i];
			return value === undefined ? [] : [{ a: a.id, b: b.id, value }];
		});
		return { ...team, chemistry };
	});
	return { ...set, match: { ...set.match, teams } };
}
