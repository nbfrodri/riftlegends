import type { VerdictGrade } from "@rift-legends/contracts";
import { clamp, idiv } from "../math/int";

// The board's trust and the sacking (plan 14 §6, S1 and S2). Pure and without
// dice: the trust is a function of the seasons' verdicts, in fixed point, and
// it reaches zero only after a grave failure (at least two verdicts, all
// missed by far) or a repeated one (more than half missed two seasons running,
// where a near miss counts half: #2236).

/** Full trust, which the board has at the start; the scale of the meter. */
export const TRUST_MAX = 10000;

/** What a season in which most objectives are met gives back, at most. */
const GAIN = 1000;
/** The share of the trust a season of more than half missed takes at least. */
const REPEATED_LOSS = TRUST_MAX / 2;

/** One verdict, as the trust reads it. */
export interface Judged {
	readonly id: string;
	readonly met: boolean;
	/** Absent when it was met and no more, or missed by far (#2236). */
	readonly grade?: VerdictGrade | undefined;
}

export interface SeasonResult {
	readonly season: number;
	/** The verdicts of the season's objectives, in the order they came. */
	readonly objectives: readonly Judged[];
	/**
	 * Set when the board could not sack in this season (D10: the first of the
	 * career or of the club, or played with the option off). It is a closed
	 * season the board forgave, so it never counts towards the trust.
	 */
	readonly protected?: boolean | undefined;
	/**
	 * How many objectives of the season in play have no verdict yet: they can
	 * still be met, so none counts as missed. A closed season has none.
	 */
	readonly pending?: number | undefined;
}

interface TrustStep extends Omit<SeasonResult, "pending"> {
	/** Each verdict with what it moved the trust when it came. */
	readonly objectives: readonly (Judged & { readonly moved: number })[];
	/** What the season added to the trust (negative: took away). */
	readonly delta: number;
	/** The trust after the season. */
	readonly trust: number;
}

export interface BoardTrust {
	readonly trust: number;
	/** The seasons that count (the last two), each with what it moved. */
	readonly steps: TrustStep[];
}

export type SackingReason = "grave" | "repeated";

/** Misses count in halves: a near one is one, a far one is two. */
const HALVES = 2;
const halvesOf = ({ met, grade }: Judged) => (met ? 0 : grade ? 1 : HALVES);
const missedHalves = ({ objectives }: SeasonResult) =>
	objectives.reduce((sum, verdict) => sum + halvesOf(verdict), 0);

/** The season's objectives, with those still to come. */
const totalOf = ({ objectives, pending = 0 }: SeasonResult) =>
	objectives.length + pending;

/** More than half of the season missed, whatever is still to come. */
const mostlyMissed = (result: SeasonResult) =>
	missedHalves(result) > totalOf(result);

/** All missed by far. One miss alone can repeat a bad season, but is never grave. */
const grave = (result: SeasonResult) =>
	totalOf(result) >= 2 && missedHalves(result) === HALVES * totalOf(result);

/** What a season gives back, in halves: a title is worth one more. */
const gainedHalves = ({ objectives }: SeasonResult) =>
	objectives.reduce(
		(sum, verdict) =>
			sum + HALVES - halvesOf(verdict) + (verdict.grade === "champion" ? 1 : 0),
		0,
	);

/**
 * What one season does to the trust. Every missed objective costs more, a near
 * miss half as much as a far one, and every met one gives back more, a title
 * the most; one still to come does neither. A grave season takes everything; a
 * season of more than half missed takes at least half, so two in a row take all
 * of it; a smaller failure takes at most a sixth, so it never adds up to a
 * sacking with a failure that was not grave or repeated.
 */
function seasonDelta(result: SeasonResult): number {
	const halves = HALVES * totalOf(result);
	if (halves === 0) return 0;
	if (grave(result)) return -TRUST_MAX;
	const share = idiv(missedHalves(result) * TRUST_MAX, halves);
	if (mostlyMissed(result))
		return -(REPEATED_LOSS + idiv((share - REPEATED_LOSS) * 4, 5));
	return idiv(GAIN * gainedHalves(result), halves) - idiv(share, 6);
}

/** Each verdict of `result` with what it moved the trust, which was `before`. */
function movedBy(result: SeasonResult, before: number) {
	let last = before;
	return result.objectives.map((verdict, n) => {
		const objectives = result.objectives.slice(0, n + 1);
		const pending = totalOf(result) - objectives.length;
		const delta = seasonDelta({ ...result, objectives, pending });
		const trust = clamp(before + delta, 0, TRUST_MAX);
		const moved = trust - last;
		last = trust;
		return { ...verdict, moved };
	});
}

/**
 * The board's trust after `seasons` (oldest first): only the last two count,
 * so a failure is forgotten after a season in between (T3), and the trust
 * never goes over full (a good season only repairs). A protected season is
 * left out first: the board could not sack in it, so its failure cannot add up
 * to a sacking in the next one (an isolated failure never sacks, T2).
 */
export function boardTrust(seasons: readonly SeasonResult[]): BoardTrust {
	let trust = TRUST_MAX;
	const steps = seasons
		.filter((result) => !result.protected)
		.slice(-2)
		.map((result): TrustStep => {
			const delta = seasonDelta(result);
			const objectives = movedBy(result, trust);
			trust = clamp(trust + delta, 0, TRUST_MAX);
			const { pending: _, ...season } = result;
			return { ...season, objectives, delta, trust };
		});
	return { trust, steps };
}

/** Why the board would sack a manager after `seasons`, or `null` (T2). */
export function sackingReason(
	seasons: readonly SeasonResult[],
): SackingReason | null {
	if (boardTrust(seasons).trust > 0) return null;
	const last = seasons.at(-1);
	return last && grave(last) ? "grave" : "repeated";
}

/** The season in play once `misses` of the pending ones are missed by far. */
const missing = (
	{ objectives, pending = 0, ...season }: SeasonResult,
	misses: number,
): SeasonResult => ({
	...season,
	objectives: [
		...objectives,
		...Array.from({ length: misses }, (_, n) => ({
			...{ id: `next-${n}`, met: false },
		})),
	],
	pending: pending - misses,
});

/**
 * Whether missing the next objective sacks at once, while something is still
 * pending in the season in play (plan 52, M2).
 */
export const nextMissSacks = (
	closed: readonly SeasonResult[],
	current: SeasonResult,
) =>
	!!current.pending && sackingReason([...closed, missing(current, 1)]) !== null;

/**
 * What missing one of the pending objectives can bring (plan 55, B3): the
 * sacking, at once or with the rest missed too, which is its worst ending;
 * less trust than now; or only a miss that counts.
 */
export function missRisk(
	closed: readonly SeasonResult[],
	current: SeasonResult,
): "sacking" | "trust" | "counts" {
	const after = (misses: number) => [...closed, missing(current, misses)];
	if (sackingReason(after(current.pending ?? 0))) return "sacking";
	return boardTrust(after(1)).trust < boardTrust(after(0)).trust
		? "trust"
		: "counts";
}

/** Any season of more than half missed, but not of everything. */
const BAD_SEASON: SeasonResult = {
	season: 0,
	objectives: [true, false, false].map((met, n) => ({ id: `${n}`, met })),
};

/**
 * Whether another season of more than half missed would sack the manager
 * (plan 52, M2): the one in play, while its pending objectives can still make
 * it one, or the one after it; or whether the next miss does. A season of
 * everything missed sacks anyone, so it puts nobody in danger before its last
 * miss. `closed` are the seasons before `current`.
 */
export function inDanger(
	closed: readonly SeasonResult[],
	current: SeasonResult,
): boolean {
	const sacksAfter = (seasons: readonly SeasonResult[]) =>
		sackingReason([...seasons, BAD_SEASON]) !== null;
	const canStillBeBad = mostlyMissed(missing(current, current.pending ?? 0));
	return (
		(canStillBeBad && sacksAfter(closed)) ||
		sacksAfter([...closed, current]) ||
		nextMissSacks(closed, current)
	);
}
