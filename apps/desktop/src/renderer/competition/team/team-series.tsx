import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../../assets/league-logo";
import { teamName, useSeriesOptions } from "../../draft/session";
import { TeamCrest } from "../../draft/team-crest";
import { scoreText } from "../../series-order";
import { competitionLogoId, dayDate } from "../names";
import { spokenResult, type TeamSeries } from "./team-text";

// Every series of the season, newest first. Each one opens the read-only
// series view (U5). The career's home lists its latest ones (plan 14, I2).

export function TeamSeriesList({
	label: title,
	series,
	year,
	where,
	onOpen,
	reserveBar = true,
}: {
	/** Its heading; «Series» by default. */
	label?: string;
	series: readonly TeamSeries[];
	year: number;
	/** Competition and stage of a series, in words. */
	where: (series: TeamSeries) => string;
	onOpen: (series: string) => void;
	/**
	 * Keeps the scrollbar's strip beside the rows (#471). A short list turns it
	 * off: its rows, and their hover, then reach the panel's edge (#1491).
	 */
	reserveBar?: boolean;
}) {
	const { t, i18n } = useTranslation();
	const options = useSeriesOptions();
	const name = (id: string) => teamName(options, id);
	const label = title ?? t("competition.standings.column.series");
	const id = useId();
	return (
		<section aria-labelledby={id} className="flex min-h-0 flex-col gap-1.5">
			<h2
				id={id}
				className="font-semibold text-[13px] text-muted uppercase tracking-[0.055em]"
			>
				{label}
			</h2>
			<ol
				aria-label={label}
				className={cn(
					"grid min-h-0 flex-1 content-start overflow-y-auto bg-panel",
					reserveBar && "scroll-edge",
				)}
			>
				{series.map((entry) => {
					const date = dayDate(year, entry.day, i18n.language);
					const place = where(entry);
					const opponent = name(entry.opponent);
					return (
						<li key={entry.series}>
							<button
								type="button"
								aria-label={t("competition.team.entry", {
									result: spokenResult(t, entry, name),
									where: place,
									date,
								})}
								onClick={() => onOpen(entry.series)}
								className="press grid w-full cursor-pointer grid-cols-[4rem_minmax(0,1fr)_3rem_5.5rem] items-center gap-3 border-canvas border-b px-3 py-[clamp(8px,1.6vh,14px)] text-left text-[14px] outline-offset-2 hover:bg-surface focus-visible:outline-2 focus-visible:outline-action"
							>
								<span className="text-muted tabular-nums">{date}</span>
								<span className="flex min-w-0 flex-col gap-1 leading-tight">
									<span className="flex min-w-0 items-center gap-2">
										<TeamCrest
											id={entry.opponent}
											name={opponent}
											className="h-5 w-7 shrink-0"
										/>
										<span className="truncate font-semibold">{opponent}</span>
									</span>
									<span className="flex min-w-0 items-center gap-1.5 text-[12px]">
										<span
											aria-hidden="true"
											className="flex w-7 shrink-0 justify-center"
										>
											<LeagueLogo
												id={competitionLogoId(entry.competition)}
												name={place}
												className="size-4"
											/>
										</span>
										<span className="truncate text-muted">{place}</span>
									</span>
								</span>
								<span className="text-center font-display tabular-nums">
									{scoreText(entry.score[0], entry.score[1])}
								</span>
								<span
									className={cn(
										"text-right font-semibold",
										entry.won ? "text-good" : "text-bad",
									)}
								>
									{t(`competition.team.${entry.won ? "won" : "lost"}`)}
								</span>
							</button>
						</li>
					);
				})}
			</ol>
		</section>
	);
}
