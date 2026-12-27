import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { countsOf } from "../../competition/honour-counts";
import { competitionName } from "../../competition/names";
import { CoreErrorMessage } from "../../core";
import { BestYears } from "./best-years";
import { lastPlayed, teamYears } from "./from-queries";
import { HistoryCards } from "./history-cards";
import { useNames, useTeamHistory } from "./history-data";
import type { PastClub } from "./history-view";
import { PlaceChart } from "./place-chart";
import { TitleCounts } from "./title-counts";
import { YearPoster } from "./year-poster";

interface ClubOfCareer {
	sessionId: number;
	team: { id: string; name: string; league?: string | undefined };
}

/** What the club has won, in the header of its screen. */
export function ClubTitles({ sessionId, team }: ClubOfCareer) {
	const { t } = useTranslation();
	const { data } = useTeamHistory(sessionId, team.id);
	return (
		data && (
			<TitleCounts
				counts={countsOf(data.years.flatMap(({ titles }) => titles))}
				none={t("history.noTitles")}
			/>
		)
	);
}

/** The «Historial» of a club (plan 27, #1724): its places, and one year. */
export function ClubHistory({ sessionId, team }: ClubOfCareer) {
	const { t } = useTranslation();
	const names = useNames(sessionId);
	const history = useTeamHistory(sessionId, team.id);
	const [picked, setPicked] = useState<number>();
	const years = useMemo(
		() => (history.data ? teamYears(names, history.data) : []),
		[names, history.data],
	);
	const { data } = history;
	if (history.error) return <CoreErrorMessage error={history.error} />;
	const year = picked ?? lastPlayed(years);
	const shown = years.find((one) => one.year === year);
	if (!data || !shown) return null;
	const club: PastClub = { id: team.id, name: team.name, team: team.id };
	const league = team.league ? competitionName(t, team.league) : "";
	const careerFrom =
		years.find(({ real }) => !real)?.year ?? (years.at(-1)?.year ?? 0) + 1;
	return (
		<HistoryCards sessionId={sessionId}>
			<div className="flex min-h-0 flex-1 flex-col gap-3">
				<PlaceChart
					club={club}
					years={years}
					league={league}
					careerFrom={careerFrom}
					year={shown.year}
					onPick={setPicked}
				/>
				<div className="grid min-h-[230px] flex-1 grid-cols-[minmax(0,1fr)_330px] gap-3">
					<YearPoster {...shown} club={club} league={league} />
					<BestYears
						club={club}
						years={years}
						order={data.best}
						league={league}
						year={shown.year}
						onPick={setPicked}
					/>
				</div>
			</div>
		</HistoryCards>
	);
}
