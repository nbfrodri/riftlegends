import type {
	PlayerStatKey,
	PlayerStatLine,
	StatFigure,
} from "@rift-legends/contracts";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { competitionName } from "../competition/names";
import {
	ESTIMATED_IN_CAREER,
	formatStat,
	type ShownStat,
	TIMELINE_STATS,
} from "./stat-format";

// The words around the pro stats (plan 42, §3.7): abbreviations, full names,
// formulas, samples and why a figure has no percentile.

/** A season of the career by its year, or the last real one. */
export type StatSeason = number | "previous";

/** The texts of the stats of `season`, in the UI language. */
export function useStatText(season: StatSeason) {
	const { t, i18n } = useTranslation();
	return useMemo(() => {
		const league = (id: string) => competitionName(t, id);
		/** Why a figure is missing or has no percentile. */
		const reason = (
			stat: PlayerStatKey,
			figure: StatFigure,
			line: PlayerStatLine,
		) => {
			if (figure.value === null)
				return season === "previous" &&
					line.league === "LPL" &&
					TIMELINE_STATS.has(stat)
					? t("stats.reason.lpl")
					: t("stats.reason.no-data");
			if (figure.percentile !== null) return null;
			return t(`stats.reason.${figure.reason}`, {
				sample: figure.sample,
				cohort: figure.cohort,
			});
		};
		return {
			league,
			abbreviation: (stat: ShownStat) => t(`stats.abbr.${stat}`),
			name: (stat: ShownStat) => t(`stats.name.${stat}`),
			formula: (stat: ShownStat) => t(`stats.formula.${stat}`),
			format: (stat: PlayerStatKey, value: number | null) =>
				formatStat(stat, value, i18n.language),
			reason,
			/** Why the season's figures of a stat are estimates, if they are. */
			estimated: (stat: ShownStat) =>
				season !== "previous" && ESTIMATED_IN_CAREER.has(stat)
					? t("stats.estimatedWhy")
					: undefined,
			/** Where the figure ranks among its cohort, or why it does not. */
			rank: (stat: PlayerStatKey, figure: StatFigure, line: PlayerStatLine) =>
				figure.percentile === null
					? reason(stat, figure, line)
					: t("stats.percentile.better", {
							percentile: figure.percentile,
							role: t(`stats.cohort.${line.role}`),
							league: league(line.league),
							cohort: figure.cohort,
						}),
			sample: (games: number) => t("stats.sample", { count: games }),
			/** «Last season (2026)» or «2027 season». */
			season: (option: StatSeason, previousYear: number | null) => {
				if (option !== "previous")
					return t("stats.season.career", { year: option });
				return previousYear === null
					? t("stats.season.previousUnknown")
					: t("stats.season.previous", { year: previousYear });
			},
		};
	}, [t, i18n.language, season]);
}
