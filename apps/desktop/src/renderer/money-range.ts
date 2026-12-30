import type { MoneyRange } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { currencyFormat, DOLLARS_PER_UNIT, inMillions } from "./money";
import type { Currency } from "./settings/currency";

// How a value known only as a range reads (plan 30, U6 to U8).

const MILLION = 1_000_000;

/** Two decimals of a million below it and one above. */
const millionStep = (amount: number) => (amount < MILLION ? 10_000 : 100_000);

/** Both ends in units of `shown`, rounded to what is told of them. */
function endsIn(range: MoneyRange, shown: Currency) {
	const [low, high] = [range.min, range.max].map(
		// To the cent, or the noise of the division would round up to one more.
		(dollars) => Math.round((100 * dollars) / DOLLARS_PER_UNIT[shown]) / 100,
	) as [number, number];
	const millions = inMillions(range.max, shown);
	const end = (amount: number, round: (steps: number) => number) => {
		const step = millions ? millionStep(amount) : 1000;
		return round(amount / step) * step;
	};
	return { millions, min: end(low, Math.floor), max: end(high, Math.ceil) };
}

/**
 * The range as it reads, in dollars: what sorts, filters or compares values
 * must not know more than the screen says. In dollars it is the core's own.
 */
export function shownRange(range: MoneyRange, shown: Currency): MoneyRange {
	const { min, max } = endsIn(range, shown);
	return {
		min: min * DOLLARS_PER_UNIT[shown],
		max: max * DOLLARS_PER_UNIT[shown],
	};
}

/**
 * Both ends without their unit. They round outwards, as the core does: the
 * value stays inside in every currency.
 */
export function rangeFigures(
	range: MoneyRange,
	language: string,
	shown: Currency,
	columnTop?: number,
) {
	const ends = endsIn(range, shown);
	const { min, max } = ends;
	const millions =
		columnTop === undefined ? ends.millions : inMillions(columnTop, shown);
	const { format } = new Intl.NumberFormat(language, {
		maximumFractionDigits: columnTop === undefined ? 2 : 3,
		useGrouping: true,
	});
	const unit = millions ? MILLION : 1;
	return { millions, min: format(min / unit), max: format(max / unit) };
}

/** «1,6–2,1 M$» or «$1.6–2.1M»: the unit once, where the language puts it. */
export function shortRange(
	range: MoneyRange,
	language: string,
	shown: Currency,
	columnTop?: number,
): string {
	const { millions, min, max } = rangeFigures(
		range,
		language,
		shown,
		columnTop,
	);
	const parts = currencyFormat(language, shown).formatToParts(0);
	const symbol = parts.find(({ type }) => type === "currency")?.value ?? "";
	const mark = millions ? "M" : "";
	return parts.at(-1)?.type === "currency"
		? `${min}–${max}\u00a0${mark}${symbol}`
		: `${symbol}${min}–${max}${mark}`;
}

/** «entre 1,6 y 2,1 millones de dólares», for a screen reader (U6). */
export function spokenRange(
	range: MoneyRange,
	language: string,
	shown: Currency,
	t: Translate,
): string {
	const { millions, min, max } = rangeFigures(range, language, shown);
	return t(`market.range.${millions ? "millions" : "units"}.${shown}`, {
		min,
		max,
	});
}
