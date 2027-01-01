import { max, min } from "../math/int";
import type { Standings } from "./standings";
import { type Criterion, type SeriesResult, winnerOf } from "./tiebreak";

// The places a team can still end at (#2232). A tie nothing has decided yet
// counts against whoever would claim it, so the range always holds the final
// place; it can only be wider than it needs to be.

/** 1-based places, both possible as far as is known. */
export interface RankRange {
	readonly best: number;
	readonly worst: number;
}

interface Pair {
	readonly a: string;
	readonly b: string;
}

/** The most ways to end that are ranked one by one: four Bo3, a matchday. */
const WAYS = 256;
/** Above it, 2^n sets are too many: every rival is taken as able. */
const RIVALS = 11;

/** The criteria that the series themselves decide, up to the first that waits. */
export function settledCriteria(criteria: readonly Criterion[]) {
	const open = criteria.findIndex(
		(criterion) =>
			criterion === "victoryTime" ||
			criterion === "tiebreakerSeries" ||
			criterion === "draw",
	);
	return open < 0 ? [...criteria] : criteria.slice(0, open);
}

/**
 * The size of the largest set of teams that `fits` with all its subsets: by
 * Hall's theorem, the most teams that can get what they need at once.
 */
function largest(
	teams: readonly string[],
	fits: (set: ReadonlySet<string>) => boolean,
) {
	if (teams.length > RIVALS) return teams.length;
	const able = new Uint8Array(1 << teams.length);
	able[0] = 1;
	let most = 0;
	for (let mask = 1; mask < able.length; mask++) {
		const smaller = teams.every(
			(_, i) => !(mask & (1 << i)) || able[mask ^ (1 << i)],
		);
		if (!smaller) continue;
		const members = teams.filter((_, i) => mask & (1 << i));
		if (!fits(new Set(members))) continue;
		able[mask] = 1;
		most = max(most, members.length);
	}
	return most;
}

/** The range by series won alone: level on wins is an open tie. */
function rangeByWins(
	team: string,
	teams: readonly string[],
	results: readonly SeriesResult[],
	fixtures: readonly Pair[],
): RankRange {
	const wins = new Map<string, number>();
	for (const result of results) {
		const winner = winnerOf(result);
		wins.set(winner, (wins.get(winner) ?? 0) + 1);
	}
	const won = (id: string) => wins.get(id) ?? 0;
	const rivals = teams.filter((id) => id !== team);
	const own = fixtures.filter(({ a, b }) => a === team || b === team);
	const others = fixtures.filter((fixture) => !own.includes(fixture));
	const meets = (id: string) =>
		own.filter(({ a, b }) => a === id || b === id).length;
	/** Read once each: the sets ask for them thousands of times. */
	const each = (of: (id: string) => number) => {
		const values = new Map(rivals.map((id) => [id, of(id)]));
		return (id: string) => values.get(id) ?? 0;
	};
	const sum = (set: ReadonlySet<string>, of: (id: string) => number) => {
		let total = 0;
		for (const id of set) total += of(id);
		return total;
	};

	// At worst the team loses all it has left: who can win at least as many?
	const short = each((id) => won(team) - won(id) - meets(id));
	const level = rivals.filter((id) => short(id) <= 0).length;
	const catching = largest(
		rivals.filter((id) => short(id) > 0),
		(set) =>
			sum(set, short) <=
			others.filter(({ a, b }) => set.has(a) || set.has(b)).length,
	);
	// At best it wins it all: who can be held to that many wins?
	const room = each((id) => won(team) + own.length - won(id));
	const held = largest(
		rivals.filter((id) => room(id) >= 0),
		(set) =>
			others.filter(({ a, b }) => set.has(a) && set.has(b)).length <=
			sum(set, room),
	);
	return { best: teams.length - held, worst: 1 + level + catching };
}

/** Every score a series can end with. */
function scoresOf({ a, b, bestOf }: Pair & { readonly bestOf: number }) {
	const wins = (bestOf + 1) / 2;
	return Array.from({ length: wins }, (_, lost): SeriesResult[] => [
		{ a, b, winsA: wins, winsB: lost },
		{ a, b, winsA: lost, winsB: wins },
	]).flat();
}

/** The places of `team` in a table, the whole tie if it is drawn. */
function placesOf(team: string, rows: Standings["rows"]): RankRange {
	const own = rows.find((row) => row.team === team);
	if (!own) throw new RangeError(`${team} is not in the table`);
	if (own.explanation.criterion !== "draw")
		return { best: own.rank, worst: own.rank };
	const { tied } = own.explanation;
	const ranks = rows
		.filter((row) => tied.includes(row.team))
		.map(({ rank }) => rank);
	return { best: ranks.reduce(min), worst: ranks.reduce(max) };
}

/**
 * The places `team` can end at in a league or a group whose `fixtures` are
 * left. `table` ranks its teams by `settledCriteria`, any tie left drawn. On
 * the last series the real criteria decide each tie, way by way; before them,
 * the series won. The first criterion has to be `seriesWins`.
 */
export function leagueRange(
	team: string,
	{
		teams,
		results,
		fixtures,
		table,
	}: {
		/** The teams of its table; `results` and `fixtures` may name others. */
		readonly teams: readonly string[];
		readonly results: readonly SeriesResult[];
		readonly fixtures: readonly (Pair & { readonly bestOf: number })[];
		readonly table: (results: readonly SeriesResult[]) => Standings["rows"];
	},
	ways = WAYS,
): RankRange {
	const count = fixtures.reduce(
		(product, { bestOf }) => product * (bestOf + 1),
		1,
	);
	const byWins = rangeByWins(team, teams, results, fixtures);
	if (count > ways || byWins.best === byWins.worst) return byWins;
	let ends: SeriesResult[][] = [[...results]];
	for (const fixture of fixtures)
		ends = ends.flatMap((end) =>
			scoresOf(fixture).map((score) => [...end, score]),
		);
	let range: RankRange | undefined;
	for (const end of ends) {
		const places = placesOf(team, table(end));
		range = range ? union(range, places) : places;
		// No criterion takes it out of its places by wins: the rest add nothing.
		if (range.best <= byWins.best && range.worst >= byWins.worst) break;
	}
	return range ?? byWins;
}

export const union = (x: RankRange, y: RankRange): RankRange => ({
	best: min(x.best, y.best),
	worst: max(x.worst, y.worst),
});
