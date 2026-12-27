import type { CareerTitles } from "@rift-legends/contracts";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { type HistorySearch, VIEWS, type View } from "./history-search";

/** What the three views share. */
export interface HistoryViewProps {
	readonly sessionId: number;
	readonly titles: CareerTitles;
	/** Those the career plays, the internationals first. */
	readonly competitions: readonly string[];
	/** The club of the user. */
	readonly own: string | null;
	readonly search: HistorySearch;
	readonly onSearch: (next: HistorySearch) => void;
}

/** The title and the choice of view, with what the view adds between them. */
export function HistoryBar({
	view,
	onSearch,
	children,
}: Pick<HistoryViewProps, "onSearch"> & { view: View; children: ReactNode }) {
	const { t } = useTranslation();
	return (
		<header className="flex shrink-0 items-center justify-between gap-4">
			<h1 className="font-bold font-display text-[27px] uppercase leading-none tracking-heading">
				{t("shell.nav.history")}
			</h1>
			{children}
			<SegmentedControl
				label={t("history.view")}
				value={view}
				onChange={(next) => onSearch(next === "year" ? {} : { view: next })}
				options={VIEWS.map((value) => ({
					value,
					label: t(`history.view.${value}`),
				}))}
				className="shrink-0 whitespace-nowrap text-[13px]"
			/>
		</header>
	);
}
