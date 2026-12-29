export interface DrawTeam {
	readonly team: string;
	readonly league: string;
	readonly region: string;
}

type PotTeam = DrawTeam & { readonly pot?: number };

const clashes = (a: DrawTeam, b: DrawTeam) =>
	a.league === b.league || a.region === b.region;

/** Whether two teams of a group share a league or a region. */
export const clashing = (group: readonly DrawTeam[]) => collisions(group) > 0;

function collisions(group: readonly DrawTeam[]): number {
	return group.reduce(
		(count, a, i) =>
			count + group.slice(i + 1).filter((b) => clashes(a, b)).length,
		0,
	);
}

/** Keep the snake's pot quotas while looking for a clash-free allocation. */
export function separateLeagues<T extends PotTeam>(initial: T[][]): T[][] {
	if (!initial.some(clashing)) return initial;
	const clean =
		fitsApart(initial, "league") &&
		fitsApart(initial, "region") &&
		cleanGroups(initial);
	if (clean) return clean;
	reduceClashes(initial);
	return initial;
}

/** Whether no league, or region, has more teams than there are groups. */
function fitsApart(
	groups: readonly (readonly DrawTeam[])[],
	key: "league" | "region",
) {
	const counts = new Map<string, number>();
	for (const team of groups.flat())
		counts.set(team[key], (counts.get(team[key]) ?? 0) + 1);
	return [...counts.values()].every((count) => count <= groups.length);
}

function byPot<T extends PotTeam>(teams: readonly T[]) {
	const pools = new Map<number | undefined, T[]>();
	for (const entry of teams) {
		const pool = pools.get(entry.pot);
		if (pool) pool.push(entry);
		else pools.set(entry.pot, [entry]);
	}
	return pools;
}

/** Groups without clashes and with the pots of `initial`, if there are any. */
function cleanGroups<T extends PotTeam>(
	initial: readonly (readonly T[])[],
): T[][] | undefined {
	const positions = initial.flatMap((group, g) =>
		group.map(({ pot }) => ({ g, pot })),
	);
	const pools = byPot(initial.flat());
	const placed: T[][] = initial.map(() => []);
	const used = new Set<T>();
	const available = (position: (typeof positions)[number]) =>
		(pools.get(position.pot) ?? []).filter(
			(entry) =>
				!used.has(entry) &&
				!placed[position.g]?.some((other) => clashes(entry, other)),
		);
	const earlier = new Set<(typeof positions)[number]>();
	const fill = (): boolean => {
		if (earlier.size === positions.length) return true;
		const remaining = positions.filter((position) => !earlier.has(position));
		const choices = remaining.map((position) => ({
			position,
			candidates: available(position),
		}));
		choices.sort((a, b) => a.candidates.length - b.candidates.length);
		const next = choices[0];
		if (!next) return false;
		const { position, candidates } = next;
		const group = placed[position.g] as T[];
		earlier.add(position);
		// Teams sharing both affiliations in a pot are interchangeable for this search.
		const tried = new Set<string>();
		for (const entry of candidates) {
			const affiliation = JSON.stringify([entry.league, entry.region]);
			if (tried.has(affiliation)) continue;
			tried.add(affiliation);
			used.add(entry);
			group.push(entry);
			if (fill()) return true;
			group.pop();
			used.delete(entry);
		}
		earlier.delete(position);
		return false;
	};
	return fill() ? placed : undefined;
}

/** A swap of the `i`-th team of `a` and the `j`-th of `b`. */
interface Swap<T> {
	readonly a: T[];
	readonly b: T[];
	readonly i: number;
	readonly j: number;
	/** Clashes it removes. */
	readonly gain: number;
}

function swap<T>({ a, b, i, j }: Omit<Swap<T>, "gain">) {
	const x = a[i] as T;
	a[i] = b[j] as T;
	b[j] = x;
}

/** Every swap of two teams of one pot between two groups. */
function* potSwaps<T extends PotTeam>(
	groups: readonly T[][],
): Generator<Swap<T>> {
	for (const [g, a] of groups.entries()) {
		for (const b of groups.slice(g + 1)) {
			const before = collisions(a) + collisions(b);
			for (const [i, x] of a.entries()) {
				for (const [j, y] of b.entries()) {
					if (x.pot !== y.pot) continue;
					const places = { a, b, i, j };
					swap(places);
					const gain = before - collisions(a) - collisions(b);
					swap(places);
					yield { ...places, gain };
				}
			}
		}
	}
}

/** When a clean draw is impossible, keep pots fixed and reduce collisions. */
function reduceClashes<T extends PotTeam>(groups: readonly T[][]) {
	for (;;) {
		let best: Swap<T> | undefined;
		for (const candidate of potSwaps(groups))
			if (candidate.gain > (best?.gain ?? 0)) best = candidate;
		if (!best) return;
		swap(best);
	}
}
