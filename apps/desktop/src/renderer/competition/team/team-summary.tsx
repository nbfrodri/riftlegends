import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { teamName, useSeriesOptions } from "../../draft/session";
import { ScoreText } from "../../score-text";
import {
	average,
	minutes,
	resultText,
	spokenResult,
	type TeamProfile,
	type TeamSeries,
	winPercent,
} from "./team-text";

// One line of the season so far: form (the latest first), streak, series and
// games won and lost, share of games won, kills per game, KDA and the average game. Plain text and numbers.

export function TeamSummary({ profile }: { profile: TeamProfile }) {
	const { t, i18n } = useTranslation();
	const { stats, streak } = profile;
	const games = stats.gamesWon + stats.gamesLost;
	const sum = (key: "kills" | "deaths" | "assists") =>
		stats.players.reduce((total, line) => total + line[key], 0);
	const winRate = winPercent(stats.gamesWon, stats.gamesLost);
	const kills = average(sum("kills"), games, i18n.language);
	const kda = average(
		sum("kills") + sum("assists"),
		Math.max(sum("deaths"), 1),
		i18n.language,
		2,
	);
	const record = (wins: number, losses: number) => (
		<ScoreText left={wins} right={losses} />
	);
	return (
		<SummaryLine>
			<SummaryItem label={t("competition.team.form")}>
				<TeamForm label={t("competition.team.form")} series={profile.recent} />
			</SummaryItem>
			{streak && (
				<SummaryItem label={t("competition.team.streak")}>
					{t(`competition.team.streak.${streak.result}`, {
						count: streak.length,
					})}
				</SummaryItem>
			)}
			<SummaryItem label={t("competition.standings.column.series")}>
				{record(stats.seriesWon, stats.seriesLost)}
			</SummaryItem>
			<SummaryItem label={t("competition.standings.column.games")}>
				{record(stats.gamesWon, stats.gamesLost)}
			</SummaryItem>
			{winRate !== null && (
				<SummaryItem label={t("competition.team.winRate")}>
					{winRate}%
				</SummaryItem>
			)}
			{kills !== null && (
				<SummaryItem label={t("competition.team.killsPerGame")}>
					{kills}
				</SummaryItem>
			)}
			{kda !== null && games > 0 && (
				<SummaryItem label={t("competition.team.kda")}>{kda}</SummaryItem>
			)}
			{stats.averageDuration !== null && (
				<SummaryItem label={t("competition.team.duration")}>
					{minutes(stats.averageDuration)}
				</SummaryItem>
			)}
		</SummaryLine>
	);
}

/** The strip of `SummaryItem`s under the header of a view of the team page. */
export function SummaryLine({ children }: { children: ReactNode }) {
	return (
		<dl className="flex flex-wrap items-end gap-x-[clamp(20px,2.6vw,44px)] gap-y-2 bg-panel px-4 py-3">
			{children}
		</dl>
	);
}

/**
 * The form: a letter per series, the latest first, won or lost by its colour
 * and in full in its tooltip and for the screen reader.
 */
export function TeamForm({
	label,
	series,
}: {
	label: string;
	series: readonly TeamSeries[];
}) {
	const { t } = useTranslation();
	const options = useSeriesOptions();
	const name = (id: string) => teamName(options, id);
	return (
		<ol aria-label={label} className="flex items-baseline gap-1.5">
			{series.map((played) => {
				const text = resultText(t, played, name);
				return (
					<li key={played.series}>
						<Tooltip content={text}>
							<span
								className={cn(
									"inline-block w-[1.1em] text-center",
									played.won ? "text-good" : "text-bad",
								)}
							>
								<span aria-hidden="true">
									{t(`competition.team.short.${played.won ? "won" : "lost"}`)}
								</span>
								<span className="sr-only">{spokenResult(t, played, name)}</span>
							</span>
						</Tooltip>
					</li>
				);
			})}
		</ol>
	);
}

export function SummaryItem({
	label,
	children,
}: {
	label: string;
	children: ReactNode;
}) {
	return (
		<div className="flex flex-col gap-0.5">
			<dt className="font-semibold text-[12px] text-muted uppercase tracking-[0.055em]">
				{label}
			</dt>
			<dd className="m-0 font-bold font-display text-[clamp(17px,1.45vw,24px)] tabular-nums leading-tight">
				{children}
			</dd>
		</div>
	);
}
