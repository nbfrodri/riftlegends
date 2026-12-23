import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { type Currency, currency } from "./settings/currency";

// The one place that turns the core's money, whole dollars, into what the
// player reads: every screen goes through `useMoney` (#1970).

/** What one unit of each currency is worth in dollars; fixed (user, 22-12). */
export const DOLLARS_PER_UNIT: Record<Currency, number> = {
	usd: 1,
	eur: 1.13,
};

const convert = (dollars: number, to: Currency) =>
	Math.round(dollars / DOLLARS_PER_UNIT[to]);

/** «3.700.000 $» or «$3,700,000»: always grouped, whole unless told. */
export function currencyFormat(
	language: string,
	shown: Currency,
	fractionDigits = 0,
) {
	return new Intl.NumberFormat(language, {
		style: "currency",
		currency: shown.toUpperCase(),
		currencyDisplay: "narrowSymbol",
		minimumFractionDigits: fractionDigits,
		maximumFractionDigits: fractionDigits,
		useGrouping: true,
	});
}

/**
 * «4,23 M$» or «$4.23M», to read at a glance. An amount that two decimals of a
 * million would round to nothing stays whole.
 */
export function shortMoney(
	dollars: number,
	language: string,
	shown: Currency,
): string {
	const amount = convert(dollars, shown);
	if (Math.abs(amount) < 10_000)
		return currencyFormat(language, shown).format(amount);
	const parts = currencyFormat(language, shown, 2).formatToParts(amount / 1e6);
	const symbolLast = parts.at(-1)?.type === "currency";
	const text = parts
		.map(({ type, value }) =>
			symbolLast && type === "currency" ? `M${value}` : value,
		)
		.join("");
	return symbolLast ? text : `${text}M`;
}

/**
 * Converts the parts of a breakdown so that they add up to their converted
 * total. Rounded one by one they can miss it by a few units, which go one each
 * to the parts that rounding moved the most the other way. `quoted` keeps its
 * own conversion: it is also told outside the breakdown.
 */
export function convertParts<Part>(
	parts: readonly (readonly [part: Part, dollars: number])[],
	to: Currency,
	quoted?: Part,
): [Part, number][] {
	const lines = parts.map(([part, dollars]) => {
		const amount = convert(dollars, to);
		return { part, amount, lost: dollars / DOLLARS_PER_UNIT[to] - amount };
	});
	const total = convert(
		parts.reduce((sum, [, dollars]) => sum + dollars, 0),
		to,
	);
	const missing = total - lines.reduce((sum, { amount }) => sum + amount, 0);
	const unit = Math.sign(missing);
	const adjusted = lines
		.filter(({ part }) => part !== quoted)
		.sort((a, b) => unit * (b.lost - a.lost))
		.slice(0, Math.abs(missing));
	for (const line of adjusted) line.amount += unit;
	return lines.map(({ part, amount }) => [part, amount]);
}

/** Formats dollars in the currency and the language the player chose. */
export function useMoney() {
	const { i18n } = useTranslation();
	const shown = useSyncExternalStore(currency.subscribe, currency.get);
	const { format } = currencyFormat(i18n.language, shown);
	return {
		money: (dollars: number) => format(convert(dollars, shown)),
		short: (dollars: number) => shortMoney(dollars, i18n.language, shown),
		/**
		 * The parts of a breakdown, which add up to `money` of their total. They
		 * have no sign: a cut is told by its name.
		 */
		moneyParts: <Part>(
			parts: readonly (readonly [part: Part, dollars: number])[],
			quoted?: Part,
		) =>
			convertParts(parts, shown, quoted).map(([, amount]) =>
				format(Math.abs(amount)),
			),
	};
}
