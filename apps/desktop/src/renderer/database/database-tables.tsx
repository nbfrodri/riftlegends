import type { ContentDatabase } from "@rift-legends/contracts";
import {
	DataTable,
	type DataTableColumn,
} from "@rift-legends/ui-kit/components/data-table";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { wantedRoles } from "../filters";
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
import { usePlayerColumns } from "./player-columns";
import { WantedRoles } from "./player-positions";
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
				<WantedRoles value={wantedRoles(filters)}>
					<PersonTable
						rows={shown}
						columns={columns}
						onOpen={onOpen}
						total={players.length}
					/>
				</WantedRoles>
			</section>
		</div>
	);
}

export function PersonTable<P extends { id: string }>({
	rows,
	columns,
	onOpen,
	total,
	staff = false,
}: {
	rows: readonly P[];
	columns: DataTableColumn<P>[];
	onOpen: (person: P, trigger: HTMLElement | null) => void;
	total: number;
	staff?: boolean;
}) {
	const { t, i18n } = useTranslation();
	const filter = usePlayerTableFilter(total);
	return (
		<DataTable
			className="min-h-0 flex-1"
			label={staff ? t("database.staff.label") : t("database.players.label")}
			data={rows}
			columns={columns}
			getRowId={(p) => p.id}
			{...filter}
			{...(staff && {
				filterPlaceholder: t("database.staff.placeholder"),
				emptyText: t("database.staff.empty"),
				countLabel: (shown: number) =>
					t("database.staff.count", { shown, total }),
			})}
			locale={i18n.language}
			onRowActivate={(p) =>
				onOpen(
					p,
					document.activeElement instanceof HTMLElement
						? document.activeElement
						: null,
				)
			}
			rowActionLabel={() => t(staff ? "staff.open" : "database.openCard")}
		/>
	);
}
