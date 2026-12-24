import { DataTable } from "@rift-legends/ui-kit/components/data-table";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCareerSession, useGameDate } from "./careers/career-session";
import { CoreErrorMessage } from "./core";
import { useContentDatabase } from "./database/content-database";
import type { DatabasePlayer } from "./database/database-filters";
import type { CellFilterKey } from "./database/player-columns";
import { type OpenPlayer, PlayerDialog } from "./database/player-dialog";
import { WantedRoles } from "./database/player-positions";
import { usePlayerTableFilter } from "./database/player-table-filter";
import { useStatsSource } from "./database/stats-queries";
import { BrowseSessionProvider } from "./draft/session";
import type { Bounds } from "./filter-panel";
import { wantedRoles } from "./filters";
import { useMarketColumns } from "./market/market-columns";
import { useMarketRows } from "./market/market-data";
import { MarketHeader } from "./market/market-header";
import {
	ActiveFilterChips,
	MarketFilterPanel,
	VALUE_STEP,
} from "./market-filter-panel";
import {
	EMPTY_FILTERS,
	filterPlayers,
	type MarketFilters,
} from "./market-filters";
import type { MarketRow } from "./market-rows";
import { playerAge } from "./player-age";

// The market (#385) lists the players of the content (#719). In a career it
// also has the header, the value and the contracts (plan 17, #1884); offers
// come with #1885, and until then a row opens the player card.

const bounds = (values: readonly number[]): Bounds | null =>
	values.length > 0 ? [Math.min(...values), Math.max(...values)] : null;

/** What the filters of a career offer: up to which value, and which ends. */
function termBounds(rows: readonly MarketRow[]) {
	const terms = rows.flatMap(({ market }) => market ?? []);
	const top = Math.max(0, ...terms.map(({ value }) => value.max));
	return {
		worth: Math.ceil(top / VALUE_STEP) * VALUE_STEP,
		ends: [
			...new Set(terms.flatMap(({ contract }) => contract?.untilSeason ?? [])),
		].sort((a, b) => a - b),
	};
}

/** The `/mercado` screen: the career's session inside one, its own outside. */
export function MarketScreen() {
	return (
		<BrowseSessionProvider>
			<Market />
		</BrowseSessionProvider>
	);
}

function Market() {
	const { t, i18n } = useTranslation();
	const language = i18n.language;
	const { block, blocked, data, error, teams, players, championNames } =
		useContentDatabase();
	const tableFilter = usePlayerTableFilter(players.length);
	const [filters, setFilters] = useState<MarketFilters>(EMPTY_FILTERS);
	const [open, setOpen] = useState<OpenPlayer | null>(null);
	const stats = useStatsSource();
	const date = useGameDate();
	const career = useCareerSession();
	// The career's date is in the year of the season it plays.
	const season = career ? Number(date.slice(0, 4)) : undefined;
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
			leagues: [...new Set(teams.flatMap((team) => team.league ?? []))],
			teams: teams
				.filter((team) => !filters.league || team.league === filters.league)
				.map((team) => ({ value: team.id, label: team.name })),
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

	return (
		<section className="flex h-full min-h-0 flex-col gap-[clamp(10px,1.4vh,18px)] px-[clamp(14px,1.35vw,28px)] py-[clamp(14px,2.1vh,24px)]">
			<h1
				className={`font-bold font-display uppercase leading-none tracking-heading ${career ? "text-[clamp(24px,2.1vw,40px)]" : "text-[clamp(29px,2.5vw,48px)]"}`}
			>
				{t("shell.nav.market")}
			</h1>
			{career && <MarketHeader session={career.session} />}
			{blocked
				? block !== "checking" && (
						<p className="text-muted">{t("market.missing")}</p>
					)
				: data && (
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
								{career && !market.ready ? (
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
												setOpen({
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
					)}
			{error && <CoreErrorMessage error={error} />}
			{open && (
				<PlayerDialog
					key={open.player.id}
					open={open}
					players={players}
					averages={data?.averages ?? []}
					championNames={championNames}
					stats={stats}
					onClose={() => setOpen(null)}
				/>
			)}
		</section>
	);
}

/** In place of the table until the core says what everybody is worth. */
function Pending({ error }: { error: Error | null }) {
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
