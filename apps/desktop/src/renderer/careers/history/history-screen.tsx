import { useMemo } from "react";
import { useActiveSeason } from "../../competition/active-season";
import { CoreErrorMessage } from "../../core";
import { SeriesContentProvider } from "../../draft/session";
import { AllProView } from "./all-pro-view";
import { competitionsIn } from "./from-queries";
import type { HistoryViewProps } from "./history-bar";
import { HistoryCards } from "./history-cards";
import { useTitles } from "./history-data";
import type { HistorySearch } from "./history-search";
import { WallView } from "./wall-view";
import { YearView } from "./year-view";

// Carrera > Historial (plan 27, #1723): who won each competition of each year,
// everything ever won on one wall, and the best five of each league.

export function HistoryScreen({
	search,
	onSearch,
}: {
	search: HistorySearch;
	onSearch: (next: HistorySearch) => void;
}) {
	const { data, mine } = useActiveSeason();
	return (
		<section className="flex h-full min-h-0 flex-col gap-3.5 px-[17px] py-[15px]">
			{data && (
				<SeriesContentProvider sessionId={data.sessionId}>
					<History
						sessionId={data.sessionId}
						own={mine ?? null}
						search={search}
						onSearch={onSearch}
					/>
				</SeriesContentProvider>
			)}
		</section>
	);
}

const SCREENS = { year: YearView, wall: WallView, allPro: AllProView };

function History({
	sessionId,
	...props
}: Omit<HistoryViewProps, "titles" | "competitions">) {
	const titles = useTitles(sessionId);
	const competitions = useMemo(
		() => (titles.data ? competitionsIn(titles.data) : []),
		[titles.data],
	);
	if (titles.error) return <CoreErrorMessage error={titles.error} />;
	if (!titles.data) return null;
	const Screen = SCREENS[props.search.view ?? "year"];
	return (
		<HistoryCards sessionId={sessionId}>
			<Screen
				{...props}
				sessionId={sessionId}
				titles={titles.data}
				competitions={competitions}
			/>
		</HistoryCards>
	);
}
