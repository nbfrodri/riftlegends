import type { CareerHistory } from "@rift-legends/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { dayDate } from "../../competition/names";
import { todayOf, useSeasonOverview } from "../../competition/season";
import { CoreErrorMessage } from "../../core";
import { type ChampionRow, ChampionRows } from "./champion-rows";
import { EventLogo } from "./event-logo";
import {
	firstOpen,
	firstYearOf,
	type Names,
	readYear,
	type YearCompetition,
} from "./from-queries";
import { HistoryBar, type HistoryViewProps } from "./history-bar";
import { useNames, useWorldChampions, useYear } from "./history-data";
import { bestChampion } from "./history-view";
import { SeasonCover } from "./season-cover";
import { YearStrip } from "./year-strip";

/** «Por año»: a champion on the front page and the others beside it. */
export function YearView(props: HistoryViewProps) {
	const { sessionId, titles, search, onSearch } = props;
	const names = useNames(sessionId);
	const { firstSeason, season } = titles;
	const year = search.year ?? yearToOpen(props);
	const history = useYear(sessionId, year);
	const worlds = useWorldChampions(names, titles);
	return (
		<>
			<HistoryBar view="year" onSearch={onSearch}>
				<YearStrip
					first={firstYearOf(titles)}
					last={season}
					year={year}
					careerFrom={firstSeason}
					champions={worlds}
					onPick={(next) => onSearch({ year: next })}
				/>
			</HistoryBar>
			{history.error && <CoreErrorMessage error={history.error} />}
			{history.data && <Year {...props} names={names} history={history.data} />}
		</>
	);
}

/**
 * The last one with something won. In the first season it is that one from
 * the start: what is to come matters more than the years before the career.
 */
function yearToOpen({
	titles: { titles, firstSeason, season },
}: HistoryViewProps) {
	const last = titles.filter(({ champion }) => champion).at(-1);
	return Math.max(last?.year ?? season, firstSeason);
}

function Year({
	sessionId,
	competitions,
	own,
	search,
	onSearch,
	names,
	history,
}: HistoryViewProps & { names: Names; history: CareerHistory }) {
	const navigate = useNavigate();
	const { year } = history;
	const read = useMemo(
		() => readYear(names, history, competitions),
		[names, history, competitions],
	);
	const starts = useStarts(sessionId, year);
	const shown =
		read.find(
			({ competition, editions }) =>
				competition === search.competition && editions.length > 0,
		) ?? read.find(({ competition }) => competition === firstOpen(read));
	const last = (shown?.editions.length ?? 0) - 1;
	const open = Math.min(search.edition ?? last, last);
	const cover = shown?.covers[open];
	const series = cover?.final?.series;
	return (
		<div className="grid min-h-0 flex-1 grid-cols-[minmax(0,626fr)_minmax(0,400fr)] gap-3">
			{shown && cover ? (
				<SeasonCover
					competition={shown.competition}
					editions={shown.editions}
					open={open}
					onOpenEdition={(edition) =>
						onSearch({ year, competition: shown.competition, edition })
					}
					untitled={shown.untitled}
					real={cover.real}
					champions={cover.champions}
					places={cover.places}
					own={own}
					onOpenFinal={
						series === undefined
							? undefined
							: () =>
									void navigate({
										to: "/carrera/serie/$series",
										params: { series },
										search: { season: year },
									})
					}
				/>
			) : (
				<NothingYet year={year} competition={read[0]?.competition} />
			)}
			<ChampionRows
				rows={read
					.filter((one) => one !== shown)
					.map((one) => rowOf(one, starts))}
				own={own}
				onOpen={(competition) => onSearch({ year, competition })}
			/>
		</div>
	);
}

type Starts = (startDay: number) => string | undefined;

/** «15 oct», of a competition that has not started. */
function useStarts(sessionId: number, year: number): Starts {
	const { i18n } = useTranslation();
	const { data } = useSeasonOverview(sessionId);
	const today = data && todayOf(data);
	return (startDay) =>
		typeof today === "number" && today <= startDay
			? dayDate(year, startDay, i18n.language)
			: undefined;
}

function rowOf(
	{ competition, editions, covers, finished, startDay }: YearCompetition,
	starts: Starts,
): ChampionRow {
	const champions = covers.at(-1)?.champions;
	return {
		competition,
		editions,
		finished,
		best: champions && bestChampion(champions),
		starts: startDay === undefined ? undefined : starts(startDay),
	};
}

/** The front page of a year without a champion. */
function NothingYet({
	year,
	competition,
}: {
	year: number;
	competition: string | undefined;
}) {
	const { t } = useTranslation();
	return (
		<div className="grid place-content-center justify-items-center gap-4 bg-panel px-10 text-center">
			{competition && (
				<span aria-hidden="true" className="opacity-40">
					<EventLogo competition={competition} className="size-28" />
				</span>
			)}
			<h2 className="text-balance font-bold font-display text-[25px] leading-[1.1] tracking-[-0.03em]">
				{t("history.nothingYet", { year })}
			</h2>
			<p className="text-muted">{t("history.nothingYetHint")}</p>
		</div>
	);
}
