import type { Role } from "@rift-legends/contracts";
import { DataTable } from "@rift-legends/ui-kit/components/data-table";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useGameDate, useSeasonYear } from "../careers/career-session";
import { CoreErrorMessage } from "../core";
import type { useContentDatabase } from "../database/content-database";
import type { DatabasePlayer } from "../database/database-filters";
import type { CellFilterKey } from "../database/player-columns";
import type { OpenPlayer } from "../database/player-dialog";
import { WantedRoles } from "../database/player-positions";
import { usePlayerTableFilter } from "../database/player-table-filter";
import type { Bounds } from "../filter-panel";
import { wantedRoles } from "../filters";
import {
	ActiveFilterChips,
	MarketFilterPanel,
	VALUE_STEP,
} from "../market-filter-panel";
import {
	EMPTY_FILTERS,
	filterPlayers,
	type MarketFilters,
} from "../market-filters";
import type { ListedTerms } from "../market-rows";
import { playerAge } from "../player-age";
import { useMarketColumns } from "./market-columns";
import { useMarketRows } from "./market-data";

// The players of the market and their filters (#385, #719, #1884). A row opens
// the player card.

export const bounds = (values: readonly number[]): Bounds | null =>
	values.length > 0 ? [Math.min(...values), Math.max(...values)] : null;

/** What the filters of a career offer: up to which value, and which ends. */
export function termBounds(rows: readonly { market?: ListedTerms }[]) {
	const terms = rows.flatMap(({ market }) => market ?? []);
	const top = Math.max(0, ...terms.map(({ value }) => value.max));
	return {
		worth: Math.ceil(top / VALUE_STEP) * VALUE_STEP,
		ends: [
			...new Set(terms.flatMap(({ contract }) => contract?.untilSeason ?? [])),
		].sort((a, b) => a - b),
	};
}

/** The leagues, and the clubs of the chosen one. */
export const clubOptions = (
	teams: ReturnType<typeof useContentDatabase>["teams"],
	league: string | null,
) => ({
	leagues: [...new Set(teams.flatMap((team) => team.league ?? []))],
	teams: teams
		.filter((team) => !league || team.league === league)
		.map((team) => ({ value: team.id, label: team.name })),
});

export function PlayersView({
	content: { block, blocked, data, teams, players },
	role,
	onOpen,
}: {
	content: ReturnType<typeof useContentDatabase>;
	/** The only position it starts with. */
	role?: Role | undefined;
	onOpen: (open: OpenPlayer) => void;
}) {
	const { t, i18n } = useTranslation();
	const language = i18n.language;
	const tableFilter = usePlayerTableFilter(players.length);
	const [filters, setFilters] = useState<MarketFilters>({
		...EMPTY_FILTERS,
		...(role && { roles: [role] }),
	});
	const date = useGameDate();
	const season = useSeasonYear();
	const market = useMarketRows(players);
	const { rows } = market;
	const shown = useMemo(
		() => filterPlayers(rows, filters, date),
		[rows, filters, date],
	);
	const terms = useMemo(
		() => (season === undefined ? {} : termBounds(rows)),
		[rows, season],
	);
	const ranges = useMemo(
		() => ({
			...clubOptions(teams, filters.league),
			age: bounds(players.flatMap((p) => playerAge(p.birthDate, date) ?? [])),
			rating: bounds(players.map((p) => p.level)) ?? ([0, 100] as const),
		}),
		[players, teams, filters.league, date],
	);
	const filterBy = useCallback(
		(key: CellFilterKey, player: DatabasePlayer) =>
			setFilters((f) =>
				key === "role"
					? { ...f, roles: [player.role] }
					: { ...f, team: player.team },
			),
		[],
	);
	const columns = useMarketColumns(season, filterBy);
	const teamName = (id: string) =>
		teams.find((team) => team.id === id)?.name ?? id;

	if (blocked)
		return block === "checking" ? null : (
			<p className="text-muted">{t("market.missing")}</p>
		);
	if (!data) return null;
	return (
		<div className="flex min-h-0 flex-1 gap-[clamp(10px,1vw,16px)]">
			<MarketFilterPanel
				filters={filters}
				onChange={setFilters}
				leagues={ranges.leagues}
				teams={ranges.teams}
				age={ranges.age}
				rating={ranges.rating}
				season={season}
				{...terms}
			/>
			<section
				aria-label={t("database.tab.players")}
				className="flex min-w-0 flex-1 flex-col gap-2"
			>
				<ActiveFilterChips
					filters={filters}
					onChange={setFilters}
					teamName={teamName}
				/>
				{season !== undefined && !market.ready ? (
					<Pending error={market.error} />
				) : (
					<WantedRoles value={wantedRoles(filters)}>
						<DataTable
							className="min-h-0 flex-1"
							label={t("market.table.label")}
							data={shown}
							columns={columns}
							getRowId={(player) => player.id}
							{...tableFilter}
							locale={language}
							onRowActivate={(player) =>
								onOpen({
									player,
									trigger:
										document.activeElement instanceof HTMLElement
											? document.activeElement
											: null,
								})
							}
							rowActionLabel={() => t("database.openCard")}
						/>
					</WantedRoles>
				)}
			</section>
		</div>
	);
}

/** In place of the table until the core says what everybody is worth. */
export function Pending({ error }: { error: Error | null }) {
	const { t } = useTranslation();
	return (
		<div className="flex-1 bg-panel px-3.5 py-3">
			{error ? (
				<CoreErrorMessage error={error} />
			) : (
				<p role="status">{t("draft.loading")}</p>
			)}
		</div>
	);
}
