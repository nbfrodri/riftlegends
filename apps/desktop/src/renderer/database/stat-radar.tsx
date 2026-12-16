import type { PlayerStatLine } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { type RadarAxisData, SeriesRadar } from "../series-radar";
import { STAT_RADAR_AXES } from "./stat-format";
import { type StatSeason, useStatText } from "./stat-text";

// The stat radar of the player card (plan 42, E7, P5): six axes by
// percentile among the same role and league. A player without any percentile
// is not drawn, and the card or the legend says why.

export interface StatRadarSeries {
	readonly handle: string;
	/** `undefined` when the player has no line in the season. */
	readonly line: PlayerStatLine | undefined;
}

export function StatRadar({
	series,
	season = "previous",
	size,
}: {
	/** The player first, then up to three to compare with. */
	series: readonly StatRadarSeries[];
	season?: StatSeason;
	size?: number;
}) {
	const { t, i18n } = useTranslation();
	const text = useStatText(season);
	const list = new Intl.ListFormat(i18n.language, { type: "conjunction" });
	const axes: RadarAxisData[] = STAT_RADAR_AXES.map(([axis, stat]) => ({
		key: axis,
		label: t(`stats.radar.axis.${axis}`),
		help: t(
			stat === "deathShare" ? "stats.radar.helpInverted" : "stats.radar.help",
			{ stat: text.abbreviation(stat) },
		),
		values: series.map(({ line }) => line?.stats[stat].percentile ?? null),
	}));
	/** Why a line has no percentile on any axis; its KDA always has a figure. */
	const noRank = (line: PlayerStatLine | undefined) => {
		if (line)
			return (
				text.reason("kda", line.stats.kda, line) ?? t("stats.reason.no-data")
			);
		return season === "previous"
			? t("stats.empty.previous")
			: t("stats.empty.season", { year: season });
	};
	const ranked = series.map((_, index) =>
		axes.some((axis) => axis.values[index] !== null),
	);
	const [player] = series;
	if (player && !ranked[0])
		return (
			<p className="grid h-full place-items-center text-center text-[clamp(13px,2vh,17px)] text-muted">
				{t("stats.radar.noPercentile", {
					reason: noRank(player.line),
				})}
			</p>
		);

	const read = (axis: RadarAxisData) => {
		const value = (index: number) =>
			axis.values[index] ?? t("stats.radar.none");
		const values =
			series.length === 1
				? `${value(0)}`
				: series
						.map(({ handle }, index) => `${handle} ${value(index)}`)
						.join(", ");
		return `${axis.label}: ${values}`;
	};

	return (
		<SeriesRadar
			axes={axes}
			series={series.map(({ handle, line }, index) => ({
				name: handle,
				note: ranked[index] ? undefined : noRank(line),
			}))}
			label={t("stats.radar.label", {
				handles: list.format(series.map(({ handle }) => handle)),
			})}
			read={read}
			size={size}
		/>
	);
}
