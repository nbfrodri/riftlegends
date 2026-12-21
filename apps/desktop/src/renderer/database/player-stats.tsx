import type { PlayerStatLine, StatFigure } from "@rift-legends/contracts";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { levelFill, levelOf } from "../level-scale";
import {
	ESTIMATED_IN_CAREER,
	type ShownStat,
	STAT_GROUPS,
} from "./stat-format";
import { StatSeasonSelect } from "./stat-season-select";
import { type StatSeason, useStatText } from "./stat-text";

// The «Estadísticas» view of the player card (plan 42, E7, §3.7): the season,
// then four groups with each figure and a bar of its percentile among the
// same role and league. The tooltip of each stat names it, gives its formula,
// its sample and where it ranks, or why it does not.

/** The columns of the player card: its attributes and their radar (#858). */
export const CARD_COLUMNS =
	"grid grid-cols-[minmax(0,1fr)_clamp(240px,19vw,360px)] gap-[clamp(24px,2.4vw,44px)]";

/**
 * The columns of the stats view: the radar's column is wider, because its
 * axis labels are words that sit beside it, not under it.
 */
export const STATS_COLUMNS =
	"grid grid-cols-[minmax(0,1fr)_clamp(320px,26vw,460px)] gap-[clamp(24px,2.4vw,44px)]";

/** The lines of a season, the one with the most games first. */
const byGames = (lines: readonly PlayerStatLine[]) =>
	[...lines].sort((a, b) => b.games - a.games);

export function PlayerStatsView({
	seasons,
	previousYear,
	season,
	onSeasonChange,
	lines,
	initialLine,
	radar,
}: {
	seasons: readonly StatSeason[];
	previousYear: number | null;
	season: StatSeason;
	onSeasonChange: (season: StatSeason) => void;
	/** The player's lines in `season`: one per league and role played. */
	lines: readonly PlayerStatLine[];
	initialLine?: PlayerStatLine | undefined;
	/** The radar of the line shown, in a column of its own beside the stats. */
	radar?: (line: PlayerStatLine) => ReactNode;
}) {
	const { t } = useTranslation();
	const text = useStatText(season);
	const sorted = byGames(lines);
	const [chosen, setChosen] = useState(() =>
		Math.max(
			0,
			sorted.findIndex(
				(line) =>
					line.league === initialLine?.league && line.role === initialLine.role,
			),
		),
	);
	const index = Math.min(chosen, Math.max(sorted.length - 1, 0));
	const line = sorted[index];
	const stats = (
		<div className="flex min-h-0 flex-col gap-[clamp(8px,1.6vh,20px)]">
			<div className="flex flex-wrap items-center gap-x-[clamp(12px,1.4vw,24px)] gap-y-2 text-[clamp(13px,2vh,17px)]">
				<StatSeasonSelect
					seasons={seasons}
					previousYear={previousYear}
					season={season}
					onChange={(next) => {
						setChosen(0);
						onSeasonChange(next);
					}}
					className="min-w-[12rem]"
				/>
				{sorted.length > 1 && (
					<SegmentedControl
						label={t("stats.line")}
						value={String(index)}
						onChange={(value) => setChosen(Number(value))}
						options={sorted.map((option, index) => ({
							value: String(index),
							label: t("stats.line.option", {
								league: text.league(option.league),
								role: t(`market.role.${option.role}`),
							}),
						}))}
					/>
				)}
				{line && (
					<span className="text-muted">
						{t("stats.summary", {
							count: line.games,
							wins: t("draft.roles.record.wins", { count: line.wins }),
						})}
					</span>
				)}
			</div>
			{line ? (
				<StatGroups line={line} season={season} />
			) : (
				<p className="text-muted text-[clamp(14px,2.2vh,19px)]">
					{season === "previous"
						? t("stats.empty.previous")
						: t("stats.empty.season", { year: season })}
				</p>
			)}
		</div>
	);
	if (!radar) return stats;
	return (
		<div className={`flex-1 ${STATS_COLUMNS}`}>
			{stats}
			{/* The radar takes the height of the stats beside it, never more (#858). */}
			<div className="relative min-h-[clamp(220px,36vh,420px)]">
				{line && <div className="absolute inset-0">{radar(line)}</div>}
			</div>
		</div>
	);
}

function StatGroups({
	line,
	season,
}: {
	line: PlayerStatLine;
	season: StatSeason;
}) {
	const { t } = useTranslation();
	return (
		<div className="grid grid-cols-4 gap-[clamp(8px,1vw,16px)]">
			{STAT_GROUPS.map(([group, stats]) => (
				<section
					key={group}
					className="border border-line bg-surface/40 px-[clamp(10px,0.8vw,14px)] py-[clamp(6px,1.1vh,14px)]"
				>
					<h3 className="mb-[clamp(2px,0.5vh,8px)] font-bold text-[clamp(14px,2.2vh,19px)] text-action uppercase tracking-wide">
						{t(`stats.group.${group}`)}
					</h3>
					<dl className="text-[clamp(13px,2vh,16px)] leading-[1.2]">
						{stats.map((stat) => (
							<StatRow key={stat} stat={stat} line={line} season={season} />
						))}
					</dl>
				</section>
			))}
		</div>
	);
}

function StatRow({
	stat,
	line,
	season,
}: {
	stat: ShownStat;
	line: PlayerStatLine;
	season: StatSeason;
}) {
	const { t } = useTranslation();
	const text = useStatText(season);
	const figure: StatFigure = line.stats[stat];
	const reason = text.reason(stat, figure, line);
	const estimated = season !== "previous" && ESTIMATED_IN_CAREER.has(stat);
	const help = [
		text.formula(stat),
		stat === "soloKills" &&
			t("stats.perGame", {
				value: text.format(
					"soloKillsPerGame",
					line.stats.soloKillsPerGame.value,
				),
			}),
		text.sample(figure.sample),
		text.rank(stat, figure, line),
	]
		.filter(Boolean)
		.join(" ");
	return (
		<div className="relative flex justify-between gap-2 pb-[clamp(8px,1.2vh,15px)]">
			<Tooltip focusable heading={text.name(stat)} content={help}>
				<dt className="min-w-0 whitespace-nowrap text-muted focus-visible:outline-offset-1">
					{text.abbreviation(stat)}
				</dt>
			</Tooltip>
			<dd className="font-semibold tabular-nums">
				{estimated ? (
					<Tooltip
						focusable
						heading={t("stats.estimated")}
						content={t("stats.estimatedWhy")}
					>
						<span className="relative focus-visible:outline-offset-1">
							{text.format(stat, figure.value)}
							<span
								aria-hidden="true"
								data-slot="estimated-mark"
								className="absolute top-0 left-full pl-px font-normal text-[0.75em] text-muted leading-none"
							>
								*
							</span>
						</span>
					</Tooltip>
				) : (
					<span aria-hidden={figure.value === null}>
						{text.format(stat, figure.value)}
					</span>
				)}
				<span className="sr-only">
					{" "}
					{figure.percentile === null
						? reason
						: t("stats.percentile", { percentile: figure.percentile })}
					{estimated && ` ${t("stats.estimated")}`}
				</span>
				<PercentileBar percentile={figure.percentile} />
			</dd>
		</div>
	);
}

/** A short bar under a figure, as wide as its percentile; empty without one. */
function PercentileBar({ percentile }: { percentile: number | null }) {
	return (
		<span
			aria-hidden="true"
			data-slot="percentile-bar"
			className="absolute inset-x-0 bottom-[clamp(3px,0.5vh,7px)] block h-[clamp(3px,0.5vh,5px)] bg-line/60"
		>
			{percentile !== null && (
				<span
					className={`block h-full ${levelFill[levelOf(percentile)]}`}
					style={{ width: `${percentile}%` }}
				/>
			)}
		</span>
	);
}
