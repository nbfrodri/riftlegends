import { useTranslation } from "react-i18next";

/** The text filter, empty state and count of a player table (Market, Database). */
export function usePlayerTableFilter(total: number) {
	const { t } = useTranslation();
	return {
		filterLabel: t("market.filter.label"),
		filterPlaceholder: t("market.filter.placeholder"),
		filterClearLabel: t("search.clear"),
		emptyText: t("market.empty"),
		countLabel: (shown: number) => t("market.count", { shown, total }),
	};
}
