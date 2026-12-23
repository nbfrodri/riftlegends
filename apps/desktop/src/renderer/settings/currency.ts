import { storedSetting } from "./stored-setting";

/** The currencies money can be shown in (plan 32, G7). */
export const CURRENCIES = ["usd", "eur"] as const;
export type Currency = (typeof CURRENCIES)[number];

export const CURRENCY_STORAGE_KEY = "riftlegends.currency";

/** Dollars, the ones the core counts in. */
export const defaultCurrency: Currency = "usd";

const parse = (value: unknown): Currency | null =>
	CURRENCIES.find((currency) => currency === value) ?? null;

/**
 * Settings > General: how money looks. The core, the facts and the saved
 * careers stay in dollars, so a change never touches a career.
 */
export const currency = storedSetting(
	CURRENCY_STORAGE_KEY,
	parse,
	defaultCurrency,
);
