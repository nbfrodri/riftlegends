import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { currencyFormat, DOLLARS_PER_UNIT } from "../money";
import { CURRENCIES, currency } from "./currency";

/** Settings > General: money in dollars or euros (plan 32, G7). */
export function CurrencySettings() {
	const { t, i18n } = useTranslation();
	const shown = useSyncExternalStore(currency.subscribe, currency.get);
	return (
		<section aria-labelledby="settings-currency" className="max-w-[640px]">
			<h2
				id="settings-currency"
				className="font-bold font-display text-[clamp(16px,1.45vw,23px)] leading-[1.1] tracking-[-0.045em]"
			>
				{t("settings.currency.title")}
			</h2>
			<p className="mt-1 text-muted">
				{t("settings.currency.description", {
					euro: currencyFormat(i18n.language, "eur").format(1),
					dollars: currencyFormat(i18n.language, "usd", 2).format(
						DOLLARS_PER_UNIT.eur,
					),
				})}
			</p>
			<SegmentedControl
				label={t("settings.currency.title")}
				value={shown}
				onChange={currency.set}
				options={CURRENCIES.map((value) => ({
					value,
					label: t(`settings.currency.${value}`),
				}))}
				className="mt-3 text-[13px]"
			/>
		</section>
	);
}
