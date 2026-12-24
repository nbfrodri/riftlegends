import type { CareerOverview } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { dayDate } from "../../competition/names";
import { resultText, spokenResult } from "../../competition/team/team-text";
import { TeamCrest } from "../../draft/team-crest";
import { scoreText } from "../../series-order";
import { small } from "./section";

type Series = CareerOverview["recent"][number];

/**
 * The latest series of a team, the last one first: the rival's crest and the
 * score, in the colour of the result. Each opens its result (I2).
 */
export function PlayedSeries({
	label,
	series,
	year,
	where,
	teamName,
	empty,
	className,
}: {
	/** Names whose they are, for the screen reader. */
	label: string;
	series: readonly Series[];
	year: number;
	where: (series: Series) => string;
	teamName: (id: string) => string;
	/** What to say before the first one; without it, nothing shows. */
	empty?: string;
	className?: string;
}) {
	const { t, i18n } = useTranslation();
	const navigate = useNavigate();
	if (!series.length)
		return empty ? (
			<section aria-label={label}>
				<p className={cn("text-muted", small)}>{empty}</p>
			</section>
		) : null;
	return (
		<section
			aria-label={label}
			className={cn("flex min-w-0 shrink-0 items-center gap-3", className)}
		>
			<span aria-hidden="true" className={cn("text-muted", small)}>
				{t("career.home.recent")}
			</span>
			<ol className="flex gap-[clamp(4px,0.5vw,10px)]">
				{series.map((played) => {
					const place = where(played);
					const date = dayDate(year, played.day, i18n.language);
					const [won, lost] = played.score;
					return (
						<li key={played.series}>
							<Tooltip
								heading={resultText(t, played, teamName)}
								content={`${place}, ${date}`}
							>
								<button
									type="button"
									aria-label={t("competition.team.entry", {
										result: spokenResult(t, played, teamName),
										where: place,
										date,
									})}
									onClick={() =>
										void navigate({
											to: "/carrera/serie/$series",
											params: { series: played.series },
										})
									}
									className="press grid w-[clamp(42px,3.7vw,66px)] cursor-pointer justify-items-center gap-1 bg-surface py-[clamp(4px,0.8vh,9px)] outline-offset-2 hover:bg-line focus-visible:outline-2 focus-visible:outline-action"
								>
									<TeamCrest
										id={played.opponent}
										name={teamName(played.opponent)}
										className="h-[clamp(16px,2.6vh,28px)] w-[clamp(22px,2.2vw,38px)]"
									/>
									<span
										className={cn(
											"whitespace-nowrap font-bold text-[clamp(12px,0.95vw,17px)] tabular-nums leading-none",
											played.won ? "text-good" : "text-bad",
										)}
									>
										{scoreText(won, lost)}
									</span>
								</button>
							</Tooltip>
						</li>
					);
				})}
			</ol>
		</section>
	);
}
