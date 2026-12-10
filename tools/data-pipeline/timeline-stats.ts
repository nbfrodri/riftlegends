import type { GameDigest } from "./timelines.ts";

/** Basis points of `part` in `whole`; 0 for an empty whole. */
export const bp = (part: number, whole: number) =>
	whole ? Math.round((part * 10_000) / whole) : 0;

/** Nearest-rank percentile of a sorted list; 0 when it is empty. */
export function percentile(sorted: number[], percent: number) {
	if (!sorted.length) return 0;
	return sorted[
		Math.max(0, Math.ceil((percent * sorted.length) / 100) - 1)
	] as number;
}

/** Games and P10, P50 and P90 of `values` (any order). */
export function spread(values: number[]) {
	const sorted = [...values].sort((a, b) => a - b);
	return {
		games: sorted.length,
		p10: percentile(sorted, 10),
		p50: percentile(sorted, 50),
		p90: percentile(sorted, 90),
	};
}

/** Deaths separated by at most this many seconds form one fight (K20). */
const fightGap = 15;

/** A game's deaths grouped into fights, in order; each fight in order too. */
export function fightsOf(deaths: GameDigest["deaths"]) {
	const result: GameDigest["deaths"][] = [];
	for (const death of deaths) {
		const current = result.at(-1);
		const last = current?.at(-1);
		if (current && last && death[0] - last[0] <= fightGap) current.push(death);
		else result.push([death]);
	}
	return result;
}

/** Level of participant `pid` at `second`. */
export const levelAt = (digest: GameDigest, pid: number, second: number) =>
	1 + (digest.levels[pid - 1] ?? []).filter((at) => at <= second).length;
