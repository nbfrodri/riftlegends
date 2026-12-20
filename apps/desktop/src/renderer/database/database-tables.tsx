import type { ContentDatabase } from "@rift-legends/contracts";
import {
	DataTable,
	type DataTableColumn,
} from "@rift-legends/ui-kit/components/data-table";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { PlayerStatusIcon } from "../assets/status-icon";
import {
	DatabaseFilterChips,
	DatabaseFilterPanel,
} from "./database-filter-panel";
import {
	type DatabaseFilters,
	type DatabasePlayer,
	EMPTY_DATABASE_FILTERS,
	filterDatabasePlayers,
} from "./database-filters";
import { LeagueCell, TeamCell, usePlayerColumns } from "./player-columns";
import { usePlayerTableFilter } from "./player-table-filter";

type Team = ContentDatabase["teams"][number];

const unique = (values: readonly string[]) => [...new Set(values)];

/** Every player with the market's filter panel (#385); a row opens the card. */
export function PlayerTable({
	players,
	teams,
	onOpen,
}: {
	players: readonly DatabasePlayer[];
	teams: readonly Team[];
	onOpen: (player: DatabasePlayer, trigger: HTMLElement | null) => void;
}) {
	const { t, i18n } = useTranslation();
	const tableFilter = usePlayerTableFilter(players.length);
	const language = i18n.language;
	const [filters, setFilters] = useState<DatabaseFilters>(
		EMPTY_DATABASE_FILTERS,
	);
	const shown = useMemo(
		() => filterDatabasePlayers(players, filters),
		[players, filters],
	);
	const { columns, country } = usePlayerColumns();
	const options = useMemo(() => {
		const levels = players.map((p) => p.level);
		return {
			leagues: unique(teams.flatMap((team) => team.league ?? [])),
			teams: teams
				.filter((team) => !filters.league || team.league === filters.league)
				.map((team) => ({ value: team.id, label: team.name })),
			nationalities: unique(players.flatMap((p) => p.nationality ?? []))
				.map((code) => ({ value: code, label: country(code) }))
				.sort((a, b) => a.label.localeCompare(b.label, language)),
			rating: [Math.min(...levels), Math.max(...levels)] as const,
		};
	}, [players, teams, filters.league, language, country]);

	const teamName = (id: string) =>
		teams.find((team) => team.id === id)?.name ?? id;

	return (
		<div className="flex min-h-0 flex-1 gap-[clamp(10px,1vw,16px)]">
			<DatabaseFilterPanel
				filters={filters}
				onChange={setFilters}
				options={options}
			/>
			<section
				aria-label={t("database.tab.players")}
				className="flex min-w-0 flex-1 flex-col gap-2"
			>
				<DatabaseFilterChips
					filters={filters}
					onChange={setFilters}
					labelOf={{ team: teamName, nationality: country }}
				/>
				<DataTable
					className="min-h-0 flex-1"
					label={t("database.players.label")}
					data={shown}
					columns={columns}
					getRowId={(player) => player.id}
					{...tableFilter}
					locale={language}
					onRowActivate={(player) =>
						onOpen(
							player,
							document.activeElement instanceof HTMLElement
								? document.activeElement
								: null,
						)
					}
					rowActionLabel={() => t("database.openCard")}
				/>
			</section>
		</div>
	);
}

/** Every coach: team, league, draft style and level, from the content. */
export function CoachTable({ teams }: { teams: readonly Team[] }) {
	const { t, i18n } = useTranslation();
	const columns = useMemo<DataTableColumn<Team>[]>(() => {
		const tenths = new Intl.NumberFormat(i18n.language, {
			minimumFractionDigits: 1,
			maximumFractionDigits: 1,
		});
		return [
			{
				id: "coach",
				header: t("database.column.coach"),
				value: (team) => team.coach.name,
				cell: (team) => (
					<span className="inline-flex items-center gap-2 align-middle">
						<PlayerStatusIcon status="coach" size={16} />
						<span className="font-semibold">{team.coach.name}</span>
					</span>
				),
				width: "9.5rem",
			},
			{
				id: "team",
				header: t("market.column.team"),
				value: (team) => team.name,
				cell: (team) => <TeamCell id={team.id} name={team.name} />,
				width: "9.5rem",
			},
			{
				id: "league",
				header: t("database.column.league"),
				value: (team) => team.league ?? "",
				cell: (team) => <LeagueCell league={team.league} />,
				width: "5.5rem",
			},
			{
				id: "style",
				header: t("database.column.style"),
				value: (team) => t(`draft.personality.${team.coach.personality}.name`),
				width: "11rem",
			},
			{
				id: "level",
				header: t("draft.coach.level"),
				value: (team) => team.coach.rating,
				cell: (team) =>
					t("draft.coach.levelValue", {
						value: tenths.format(team.coach.rating / 10),
					}),
				numeric: true,
				width: "6.5rem",
			},
		];
	}, [t, i18n.language]);
	return (
		<section
			aria-label={t("database.tab.coaches")}
			className="flex min-h-0 flex-1 flex-col"
		>
			<DataTable
				className="min-h-0 flex-1"
				label={t("database.coaches.label")}
				data={teams}
				columns={columns}
				getRowId={(team) => team.id}
				filterLabel={t("market.filter.label")}
				filterPlaceholder={t("database.coaches.placeholder")}
				filterClearLabel={t("search.clear")}
				emptyText={t("database.coaches.empty")}
				countLabel={(count) =>
					t("database.coaches.count", { shown: count, total: teams.length })
				}
				locale={i18n.language}
			/>
		</section>
	);
}
