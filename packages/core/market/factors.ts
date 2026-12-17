import { MARKET_VALUE } from "@rift-legends/contracts";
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

const LEAGUE_MAX = 10_000;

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

export function leagueFactor(leagueLevel: number): number {
	if (
		!Number.isSafeInteger(leagueLevel) ||
		leagueLevel < 0 ||
		leagueLevel > LEAGUE_MAX
	) {
		throw new RangeError(`League level must be 0..10000, got ${leagueLevel}`);
	}
	const { floor, span } = MARKET_VALUE.league;
	return floor + roundHalfEven(span * leagueLevel, LEAGUE_MAX);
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
