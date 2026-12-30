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

/** A table uses its highest amount to choose one unit for all rows. */
export const inMillions = (top: number, shown: Currency) =>
	top / DOLLARS_PER_UNIT[shown] >= 100_000;

/**
 * «4,23 M$» or «$4.23M», to read at a glance. An amount that two decimals of a
 * million would round to nothing stays whole.
 */
export function shortMoney(
	dollars: number,
	language: string,
	shown: Currency,
	columnTop?: number,
): string {
	const amount = convert(dollars, shown);
	const millions =
		columnTop === undefined
			? Math.abs(amount) >= 10_000
			: inMillions(columnTop, shown);
	if (!millions) return currencyFormat(language, shown).format(amount);
	const digits = Math.abs(amount) < 100_000 && columnTop !== undefined ? 3 : 2;
	const parts = currencyFormat(language, shown, digits).formatToParts(
		amount / 1e6,
	);
	const symbolLast = parts.at(-1)?.type === "currency";
	const text = parts
		.map(({ type, value }) =>
			symbolLast && type === "currency" ? `M${value}` : value,
		)
		.join("");
	return symbolLast ? text : `${text}M`;
}

/** What separates thousands in the language, besides spaces. */
const groupIn = (language: string) =>
	new Intl.NumberFormat(language, { useGrouping: true })
		.formatToParts(1_000_000)
		.find(({ type }) => type === "group")?.value ?? ",";

export interface WrittenMoney {
	readonly dollars: number;
	/** Written in millions, which rounds it, and not whole. */
	readonly isMillions: boolean;
	/**
	 * Its dollars if what separates its decimals were the thousands of another
	 * language: «465,000» in Spanish.
	 */
	readonly asThousands?: number;
}

/**
 * The dollars of a figure the player wrote in the currency shown: «560.000»,
 * or in millions if it says so or has decimals, as `shortMoney` tells it:
 * «0,56». `null` if it is none.
 */
export function parseMoney(
	text: string,
	language: string,
	shown: Currency,
): WrittenMoney | null {
	const written = text.replace(/[\s$€]/g, "").toLowerCase();
	const digits = written.replace(/m$/, "");
	const group = groupIn(language) === "." ? "\\." : ",";
	const isWhole = new RegExp(`^(\\d+|[1-9]\\d{0,2}(${group}\\d{3})+)$`).test(
		digits,
	);
	const amount = isWhole
		? Number(digits.replace(/\D/g, ""))
		: /^\d*[.,]\d+$/.test(digits)
			? Number(digits.replace(",", "."))
			: null;
	if (amount === null) return null;
	const isMillions = !isWhole || written !== digits;
	const units = amount * (isMillions ? 1e6 : 1);
	const inDollars = (figure: number) =>
		Math.round(figure * DOLLARS_PER_UNIT[shown]);
	return {
		dollars: inDollars(units),
		isMillions,
		...(/^[1-9]\d{0,2}[.,]\d{3}$/.test(written) &&
			!isWhole && {
				asThousands: inDollars(Number(written.replace(/\D/g, ""))),
			}),
	};
}

/**
 * What a written figure means where it can be from `least` to `most`: one that
 * reads as too many millions and fits in thousands is in thousands (#1890).
 */
export function meantMoney(
	{ dollars, isMillions, asThousands }: WrittenMoney,
	{ least, most }: { readonly least: number; readonly most: number },
): Pick<WrittenMoney, "dollars" | "isMillions"> {
	return asThousands !== undefined &&
		dollars > most &&
		asThousands >= least &&
		asThousands <= most
		? { dollars: asThousands, isMillions: false }
		: { dollars, isMillions };
}

/**
 * The first of `told` that, read on screen and written back, gives `dollars`:
 * a figure copied from the screen, or a handle over it, is that one and not
 * what rounding left of it. One with more decimals is not (#1890).
 */
export const exactMoney = (
	dollars: number,
	told: readonly (number | null)[],
	readBack: (dollars: number) => number | undefined,
) =>
	told.find((exact) => exact !== null && readBack(exact) === dollars) ??
	dollars;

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
		short: (dollars: number, columnTop?: number) =>
			shortMoney(dollars, i18n.language, shown, columnTop),
		/** Without the symbol, to write over it. */
		figure: (dollars: number) =>
			convert(dollars, shown).toLocaleString(i18n.language, {
				useGrouping: true,
			}),
		parse: (text: string) => parseMoney(text, i18n.language, shown),
		/** What one unit of what is on screen is worth. */
		unit: DOLLARS_PER_UNIT[shown],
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
