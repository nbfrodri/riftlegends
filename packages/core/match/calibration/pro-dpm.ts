import { ROLES, type Role } from "@rift-legends/contracts";
import { loadRealContent } from "../../content/real";
import { lazy } from "../../test/lazy";
import { type ChampionKind, championKind, MIN_LINES } from "../champion-kind";
import { LEAGUES } from "./pro-crossings";
import { primaryPools } from "./scenarios";

// What K47 (#1132) compares the damage per minute of a pool with. The pools
// with real champions draw every champion of a role as often, so their kinds
// are not the pros': 10 % of their tops are engages, against 24 %. As the
// damage goes by kind, each pro line weighs by how often the pool draws its
// kind over how often the pros play it (#2027; user, 25-12).

type Kind = ChampionKind | null;
type ByRole<T> = Readonly<Record<Role, T>>;
/** P10, median and P90 of the damage to champions per minute. */
type Spread = readonly [number, number, number];

/** One pro line: his champion's kind and his damage to champions per minute. */
export interface DpmLine {
	readonly kind: Kind;
	readonly dpm: number;
}

const byRole = <T>(of: (role: Role, index: number) => T) =>
	Object.fromEntries(ROLES.map((role, i) => [role, of(role, i)])) as Record<
		Role,
		T
	>;

const kindsById = lazy(
	() =>
		new Map(
			loadRealContent().draft.champions.map((c) => [c.id, championKind(c)]),
		),
);

/** The five lines of a team, in `ROLES` order, or none if a role is missing. */
function fullTeam(lines: (typeof LEAGUES)[number]["games"][number]["lines"]) {
	const own = ROLES.flatMap((role) => lines.filter((l) => l.role === role));
	return own.length === ROLES.length && lines.length === ROLES.length
		? own
		: [];
}

/** The pros' lines of 2026 by role, from the games with both teams complete. */
export const dpmLines = lazy((): ByRole<readonly DpmLine[]> => {
	const lines = byRole((): DpmLine[] => []);
	for (const { games } of LEAGUES)
		for (const game of games) {
			const seconds = game.lengthSeconds ?? 0;
			const teams = game.teams.map(({ id }) =>
				fullTeam(game.lines.filter((line) => line.team === id)),
			);
			if (seconds <= 0 || teams.some((team) => team.length === 0)) continue;
			for (const line of teams.flat())
				lines[line.role as Role].push({
					kind: kindsById().get(line.champion ?? "") ?? null,
					dpm: ((line.damageToChampions ?? 0) * 60) / seconds,
				});
		}
	return lines;
});

/** The kind of each champion the pools with real champions draw, by role. */
export const poolKinds = lazy((): ByRole<readonly Kind[]> => {
	const pools = primaryPools(loadRealContent().draft);
	return byRole((_, i) =>
		(pools[i] ?? []).map((id) => kindsById().get(id) ?? null),
	);
});

/** Rounding of the added weights: far less than one line's. */
const EPSILON = 1e-9;

const count = (kinds: readonly Kind[]) => {
	const counts = new Map<Kind, number>();
	for (const kind of kinds) counts.set(kind, (counts.get(kind) ?? 0) + 1);
	return counts;
};

/**
 * P10, median and P90 of the pros' lines weighted to the kinds of `mix`. A
 * kind with too few pro lines is read as its whole role, as its damage share
 * is (`damageShareOf`).
 */
export function weightedDpm(
	lines: readonly DpmLine[],
	mix: readonly Kind[],
): Spread {
	const pros = count(lines.map((line) => line.kind));
	const pool = count(mix);
	const own = (kind: Kind) => (pros.get(kind) ?? 0) >= MIN_LINES;
	const wholeRole = mix.filter((kind) => !own(kind)).length / lines.length;
	const weighted = [...lines]
		.sort((a, b) => a.dpm - b.dpm)
		.map(({ kind, dpm }) => ({
			dpm,
			weight:
				wholeRole +
				(own(kind) ? (pool.get(kind) ?? 0) / (pros.get(kind) ?? 1) : 0),
		}));
	const total = weighted.reduce((sum, { weight }) => sum + weight, 0);
	const at = (share: number) => {
		let below = 0;
		for (const { dpm, weight } of weighted) {
			below += weight;
			if (below > total * share + EPSILON) return dpm;
		}
		return 0;
	};
	return [at(0.1), at(0.5), at(0.9)];
}

const rounded = (value: number) => (value + 0.5) | 0;

/** K47's reference by role: the pros' lines at the pools' kinds, rounded. */
export const poolDpm = lazy(
	(): ByRole<Spread> =>
		byRole((role) => {
			const [low, median, high] = weightedDpm(
				dpmLines()[role],
				poolKinds()[role],
			);
			return [rounded(low), rounded(median), rounded(high)];
		}),
);
