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

/** How many a ranking shows. */
const SHOWN = 3;

/**
 * Him between the next one above and the next one below or, at an end, the
 * three of it; each with his index in `rows`.
 */
export function neighbours<Row>(
	rows: readonly Row[],
	isOwn: (row: Row) => boolean,
) {
	const from = Math.max(
		0,
		Math.min(rows.findIndex(isOwn) - 1, rows.length - SHOWN),
	);
	return rows
		.slice(from, from + SHOWN)
		.map((row, at) => ({ row, index: from + at, own: isOwn(row) }));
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
