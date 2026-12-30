import {
	TEAM_STATS,
	type TeamStatKey,
	type TeamStatLine,
} from "@rift-legends/contracts";
import {
	DataTable,
	type DataTableColumn,
} from "@rift-legends/ui-kit/components/data-table";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { clock } from "../draft/result-data";
import { TeamCell } from "./player-columns";
import { formatStat } from "./stat-format";
import { type StatSeason, useStatText } from "./stat-text";

const stats = Object.keys(TEAM_STATS) as TeamStatKey[];

export function TeamLeaders({
	season,
	lines,
	names,
}: {
	season: StatSeason;
	lines: readonly TeamStatLine[] | undefined;
	names: ReadonlyMap<string, string> | undefined;
}) {
	const { t, i18n } = useTranslation();
	const text = useStatText(season);
	const data = useMemo(
		() => [...(lines ?? [])].sort((a, b) => b.games - a.games),
		[lines],
	);
	const columns = useMemo<DataTableColumn<TeamStatLine>[]>(() => {
		const name = ({ team }: TeamStatLine) => names?.get(team) ?? team;
		return [
			{
				id: "team",
				header: t("market.column.team"),
				value: name,
				cell: (line) => <TeamCell id={line.team} name={name(line)} />,
				width: "12rem",
			},
			...(["games", "wins"] as const).map((id) => ({
				id,
				header: t(id === "games" ? "stats.leaders.games" : "stats.teams.wins"),
				value: (line: TeamStatLine) => line[id],
				numeric: true,
				descFirst: true,
				width: id === "wins" ? "6rem" : "5rem",
			})),
			...stats.map(
				(id): DataTableColumn<TeamStatLine> => ({
					id,
					header: t(`stats.teams.${id}`),
					headerHelp: { heading: t(`stats.teams.help.${id}`) },
					value: (line) => line.stats[id].value,
					cell: (line) => {
						const { sample, value } = line.stats[id];
						return (
							<Tooltip
								content={
									value === null &&
									season === "previous" &&
									line.league === "LPL" &&
									id !== "dragonControl" &&
									id !== "averageDuration"
										? t("stats.teams.lpl")
										: text.sample(sample)
								}
							>
								<span>
									{value !== null && id === "averageDuration"
										? clock(value)
										: formatStat("firstBloodRate", value, i18n.language)}
								</span>
							</Tooltip>
						);
					},
					numeric: true,
					descFirst: id !== "averageDuration",
					width: id === "averageDuration" ? "6.5rem" : "5rem",
				}),
			),
		];
	}, [names, text, t, i18n.language, season]);
	return (
		<DataTable
			className="min-h-0 flex-1"
			label={t("stats.teams.label")}
			data={data}
			columns={columns}
			getRowId={(line) => line.team}
			filterLabel={t("market.filter.label")}
			filterPlaceholder={t("market.column.team")}
			filterClearLabel={t("search.clear")}
			emptyText={t("database.filters.noMatch")}
			countLabel={(shown, total, filtered) =>
				filtered
					? t("stats.teams.count", { shown, total })
					: t("stats.teams.all", { shown })
			}
			locale={i18n.language}
		/>
	);
}
