import { MARKET_VALUE } from "@rift-legends/contracts";
import { leagueFinances } from "../content/league-finances";
import { SCALE } from "../math/fixed";
import { clamp, min, roundHalfEven } from "../math/int";

// Plan 30 §8.2: the parts the player and the staff value share. Factors are
// fixed point (10,000 is 1) and every step rounds half to even into whole
// dollars, so the parts of the breakdown are differences of whole numbers.

/** Titles with the team in the last two seasons. */
export interface Titles {
	readonly league: number;
	readonly international: number;
}

/** The value in whole dollars and what each part adds to it (V6). */
export interface MarketValue<Part extends string> {
	readonly value: number;
	readonly parts: Readonly<Record<Part, number>>;
}

/** Whole dollars of a level in fixed point, linear between the table rows. */
export function baseValue(level: number): number {
	let below: readonly [number, number] = MARKET_VALUE.base[0];
	if (level <= below[0] * SCALE) return below[1];
	for (const row of MARKET_VALUE.base) {
		const [from, to] = [below[0] * SCALE, row[0] * SCALE];
		if (level <= to) {
			return (
				below[1] +
				roundHalfEven((row[1] - below[1]) * (level - from), to - from)
			);
		}
		below = row;
	}
	return below[1];
}

/** What the league pays, as data: a league without a factor is an error. */
export function leagueFactor(league: string): number {
	const row = Object.hasOwn(MARKET_VALUE.league, league)
		? MARKET_VALUE.league[league]
		: undefined;
	if (!row) throw new RangeError(`League without a market factor: ${league}`);
	return row.factor;
}

export function titlesBonus({ league, international }: Titles): number {
	for (const count of [league, international]) {
		if (!Number.isSafeInteger(count) || count < 0) {
			throw new RangeError(`Titles must be whole and not negative: ${count}`);
		}
	}
	const { titles } = MARKET_VALUE;
	return min(
		league * titles.league + international * titles.international,
		titles.max,
	);
}

/** Dollars times a fixed-point factor, rounded half to even. */
export const times = (dollars: number, factor: number) =>
	roundHalfEven(dollars * factor, SCALE);

/** The value within its limits, and the dollars the limits add. */
export function limited(dollars: number) {
	const { min: low, max: high } = MARKET_VALUE.limits;
	const value = clamp(dollars, low, high);
	return { value, limit: value - dollars };
}

/** The yearly wage a value earns in `league` (plan 30, C3 and P11). */
export const wageOf = (value: number, league: string) =>
	times(value, leagueFinances(league).salaryShare);
