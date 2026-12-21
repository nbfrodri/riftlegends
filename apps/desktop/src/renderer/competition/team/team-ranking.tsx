import type { CareerTeamRanking } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../../assets/league-logo";
import {
	PlaceMove,
	PointsMove,
	useTeamRanking,
} from "../../careers/world-ranking";
import { CoreErrorMessage } from "../../core";
import { TeamCrest } from "../../draft/team-crest";
import { scoreText } from "../../series-order";
import { shortRankingWeek } from "../calendar/calendar-dates";
import { competitionLogoId } from "../names";
import { useTeamNames } from "../season";
import { type ChartSize, RankingChart } from "./ranking-chart";
import { rankedWeeks } from "./ranking-timeline";
import { SummaryItem, SummaryLine } from "./team-summary";
import { spokenResult } from "./team-text";

// The «Ranking» view of a club in a career (plan 51, U4): where it stands, its
// place week by week and its last series with what each one was worth.

type Series = CareerTeamRanking["series"][number];
type Where = (series: { competition: string; stage: string }) => string;

/** The core gives the expected result and the score factor in ten-thousandths. */
const SCALE = 10_000;

export function TeamRanking({
	sessionId,
	team,
	where,
}: {
	sessionId: number;
	team: string;
	where: Where;
}) {
	const { data, error } = useTeamRanking(sessionId, team);
	const teamName = useTeamNames(sessionId);
	if (error) return <CoreErrorMessage error={error} />;
	return (
		data && <TeamRankingView ranking={data} teamName={teamName} where={where} />
	);
}

export function TeamRankingView({
	ranking: { weeks, series },
	teamName,
	where,
	size,
}: {
	ranking: CareerTeamRanking;
	teamName: (team: string) => string;
	where: Where;
	/** Size of the chart in px; without it, the chart fills its box. */
	size?: ChartSize;
}) {
	const { t } = useTranslation();
	const [previous, current] = [weeks.at(-2), weeks.at(-1)];
	if (!current) return null;
	return (
		<>
			<SummaryLine>
				<SummaryItem label={t("ranking.place")}>
					<span className="flex items-center gap-2">
						{current.place}
						{previous && <PlaceMove from={previous.place} to={current.place} />}
					</span>
				</SummaryItem>
				<SummaryItem label={t("ranking.points")}>{current.points}</SummaryItem>
				<SummaryItem label={t("ranking.best")}>
					{Math.min(...weeks.map(({ place }) => place))}
				</SummaryItem>
			</SummaryLine>
			{rankedWeeks(weeks).length === 0 ? (
				<p className="text-muted">{t("ranking.noWeeks")}</p>
			) : (
				<div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] gap-[clamp(12px,1.4vw,24px)]">
					<Block title={t("ranking.weeks")}>
						<div className="relative min-h-0 flex-1 bg-panel p-3">
							<RankingChart weeks={weeks} size={size} />
						</div>
					</Block>
					<Block title={t("ranking.lastSeries")}>
						{series.length === 0 ? (
							<p className="bg-panel px-3 py-2 text-[14px] text-muted">
								{t("ranking.noSeries")}
							</p>
						) : (
							<ol
								aria-label={t("ranking.lastSeries")}
								className="grid min-h-0 content-start overflow-y-auto bg-panel"
							>
								{Array.from(series.entries(), ([slot, entry]) => (
									<SeriesEntry
										key={slot}
										series={entry}
										opponent={teamName(entry.opponent)}
										result={spokenResult(t, entry, teamName)}
										where={where(entry)}
										withYear={entry.year !== current.year}
									/>
								))}
							</ol>
						)}
					</Block>
				</div>
			)}
		</>
	);
}

function Block({ title, children }: { title: string; children: ReactNode }) {
	const id = useId();
	return (
		<section aria-labelledby={id} className="flex min-h-0 flex-col gap-1.5">
			<h2
				id={id}
				className="font-semibold text-[13px] text-muted uppercase tracking-[0.055em]"
			>
				{title}
			</h2>
			{children}
		</section>
	);
}

/** A series, the points it moved and the three numbers they come from. */
function SeriesEntry({
	series,
	opponent,
	result,
	where,
	withYear,
}: {
	series: Series;
	opponent: string;
	result: string;
	where: string;
	/** Dates a series of an earlier season than the latest week. */
	withYear: boolean;
}) {
	const { t, i18n } = useTranslation();
	const [wins, losses] = series.score;
	const format = (value: number, options?: Intl.NumberFormatOptions) =>
		new Intl.NumberFormat(i18n.language, options).format(value / SCALE);
	return (
		<li className="grid gap-1.5 border-canvas border-b px-3 py-[clamp(7px,1.2vh,14px)] text-[14px] last:border-b-0">
			<span className="sr-only">{result}</span>
			<div className="grid grid-cols-[minmax(0,1fr)_3rem_4.5rem] items-center gap-3">
				<span aria-hidden="true" className="flex min-w-0 items-center gap-2">
					<TeamCrest
						id={series.opponent}
						name={opponent}
						className="h-5 w-7 shrink-0"
					/>
					<span className="truncate font-semibold">{opponent}</span>
				</span>
				<span
					aria-hidden="true"
					className="text-center font-display tabular-nums"
				>
					{scoreText(wins, losses)}
				</span>
				<span className="text-right">
					{series.change.direction === "same" ? (
						<Tooltip content={t("ranking.same")}>
							<span
								role="img"
								aria-label={t("ranking.same")}
								className="font-semibold text-muted tabular-nums"
							>
								0
							</span>
						</Tooltip>
					) : (
						<PointsMove {...series.change} />
					)}
				</span>
			</div>
			<div className="flex items-center gap-2 text-[12px] text-muted">
				<span aria-hidden="true" className="flex w-7 shrink-0 justify-center">
					<LeagueLogo
						id={competitionLogoId(series.competition)}
						name={where}
						className="size-4"
					/>
				</span>
				<span className="min-w-0 flex-1 truncate">{where}</span>
				<span className="shrink-0 tabular-nums">
					{shortRankingWeek(series.year, series.week, i18n.language, withYear)}
				</span>
			</div>
			<dl className="flex flex-wrap gap-x-4 gap-y-0.5 pl-9 text-[12px] tabular-nums">
				<Factor label={t("ranking.expected")}>
					{format(series.expected, {
						style: "percent",
						maximumFractionDigits: 0,
					})}
				</Factor>
				<Factor label={t("ranking.stageWeight")}>{series.k}</Factor>
				<Factor label={t("ranking.scoreFactor")}>
					{t("ranking.times", { value: format(series.m) })}
				</Factor>
			</dl>
		</li>
	);
}

function Factor({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="flex gap-1.5">
			<dt className="text-muted">{label}</dt>
			<dd className="m-0 font-semibold">{children}</dd>
		</div>
	);
}
