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
}

interface TrustStep extends SeasonResult {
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

/** Whether `halves` missed are more than half of `total` objectives. */
const overHalf = (halves: number, total: number) => halves > total;

/** A season of more than half of its objectives missed. */
const mostlyMissed = (result: SeasonResult) =>
	overHalf(missedHalves(result), result.objectives.length);

/** All missed by far. One miss alone can repeat a bad season, but is never grave. */
const grave = (result: SeasonResult) =>
	result.objectives.length >= 2 &&
	missedHalves(result) === HALVES * result.objectives.length;

/** What the titles of a season add to it: each, half of an objective met. */
function titleGain({ objectives }: SeasonResult) {
	const titles = objectives.filter(({ grade }) => grade === "champion").length;
	return idiv(GAIN * titles, HALVES * objectives.length);
}

/**
 * What one season does to the trust. Every missed objective costs more, a near
 * miss half as much as a far one, and every met one gives back more, a title
 * the most. A grave season takes everything; a season of more than half missed
 * takes at least half, so two in a row take all of it;
 * a smaller failure takes at most a sixth, so it never adds up to a sacking
 * with a failure that was not grave or repeated.
 */
function seasonDelta(result: SeasonResult): number {
	const total = result.objectives.length;
	if (total === 0) return 0;
	if (grave(result)) return -TRUST_MAX;
	const share = idiv(missedHalves(result) * TRUST_MAX, HALVES * total);
	if (mostlyMissed(result))
		return -(REPEATED_LOSS + idiv((share - REPEATED_LOSS) * 4, 5));
	return (
		idiv(GAIN * (TRUST_MAX - share), TRUST_MAX) +
		titleGain(result) -
		idiv(share, 6)
	);
}

/** Each verdict of `result` with what it moved the trust, which was `before`. */
function movedBy(result: SeasonResult, before: number) {
	let last = before;
	return result.objectives.map((verdict, n) => {
		const objectives = result.objectives.slice(0, n + 1);
		const trust = clamp(
			before + seasonDelta({ ...result, objectives }),
			0,
			TRUST_MAX,
		);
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
			return { ...result, objectives, delta, trust };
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

/**
 * Whether missing the next objective sacks at once, while something is still
 * `pending` in the season in play (plan 52, M2).
 */
export const nextMissSacks = (
	closed: readonly SeasonResult[],
	current: SeasonResult,
	pending: number,
) =>
	pending > 0 &&
	sackingReason([
		...closed,
		{
			...current,
			objectives: [...current.objectives, { id: "next", met: false }],
		},
	]) !== null;

/**
 * What missing one of the `pending` objectives can bring (plan 55, B3): the
 * sacking, at once or with the rest missed too, which is its worst ending;
 * less trust than now; or only a miss that counts.
 */
export function missRisk(
	closed: readonly SeasonResult[],
	current: SeasonResult,
	pending: number,
): "sacking" | "trust" | "counts" {
	const missing = (misses: number) => {
		const missed = Array.from({ length: misses }, (_, n) => ({
			...{ id: `next-${n}`, met: false },
		}));
		const objectives = [...current.objectives, ...missed];
		return [...closed, { ...current, objectives }];
	};
	if (sackingReason(missing(pending))) return "sacking";
	return boardTrust(missing(1)).trust < boardTrust(missing(0)).trust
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
 * (plan 52, M2): the one in play, while its `pending` objectives can still make
 * it one, or the one after it. A season of everything missed sacks anyone, so
 * it puts nobody in danger. `closed` are the seasons before `current`.
 */
export function inDanger(
	closed: readonly SeasonResult[],
	current: SeasonResult,
	pending: number,
): boolean {
	const sacksAfter = (seasons: readonly SeasonResult[]) =>
		sackingReason([...seasons, BAD_SEASON]) !== null;
	const canStillBeBad = overHalf(
		missedHalves(current) + HALVES * pending,
		current.objectives.length + pending,
	);
	return (
		(canStillBeBad && sacksAfter(closed)) || sacksAfter([...closed, current])
	);
}
