import type { MoneyRange } from "@rift-legends/contracts";
import { type MarketRow, type MarketTerms, valueCentre } from "../market-rows";

// The value of a player beside those of his position in his league (#1677).
// All of it comes from the ranges on screen, so it never tells the real order.

type ValuedRow = MarketRow & { readonly market: MarketTerms };

const isValued = (row: MarketRow): row is ValuedRow => row.market !== undefined;

/** The dearest first. */
export const byValue = (a: { value: MoneyRange }, b: { value: MoneyRange }) =>
	valueCentre(b.value) - valueCentre(a.value);

/** Him among them, the dearest first; empty with nobody to compare with. */
export function rivalsOf(
	player: MarketRow,
	rows: readonly MarketRow[],
): readonly ValuedRow[] {
	const { id, league, role } = player;
	if (!league || !player.market) return [];
	const rivals = rows
		.filter(isValued)
		.filter((row) => row.role === role && row.league === league)
		.sort((a, b) => byValue(a.market, b.market));
	return rivals.some((row) => row.id !== id) ? rivals : [];
}

/**
 * His place by the centre shown. It is sure only if no other range touches
 * his; two with the same centre share it.
 */
export function placeAmong(own: MoneyRange, others: readonly MoneyRange[]) {
	const centre = valueCentre(own);
	return {
		place: 1 + others.filter((other) => valueCentre(other) > centre).length,
		sure: others.every(({ min, max }) => min > own.max || max < own.min),
	};
}
