import type { MoneyRange } from "@rift-legends/contracts";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { shortRange, spokenRange } from "../money-range";
import { currency } from "../settings/currency";

/** How a value known as a range reads on screen and out loud. */
export function useMoneyRange() {
	const { t, i18n } = useTranslation();
	const shown = useSyncExternalStore(currency.subscribe, currency.get);
	return {
		short: (range: MoneyRange, columnTop?: number) =>
			shortRange(range, i18n.language, shown, columnTop),
		spoken: (range: MoneyRange) => spokenRange(range, i18n.language, shown, t),
	};
}

export function ValueText({ range }: { range: MoneyRange }) {
	const { short, spoken } = useMoneyRange();
	return (
		<>
			<span aria-hidden="true">{short(range)}</span>
			<span className="sr-only">{spoken(range)}</span>
		</>
	);
}
