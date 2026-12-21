import {
	CellText,
	DataTable,
	type DataTableColumn,
} from "@rift-legends/ui-kit/components/data-table";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../../assets/game-role-icon";
import { PlayerStatusIcon } from "../../assets/status-icon";
import { useCareerSession } from "../../careers/career-session";
import {
	type DatabasePlayer,
	databasePlayers,
} from "../../database/database-filters";
import { type OpenPlayer, PlayerDialog } from "../../database/player-dialog";
import { PlayerPortrait } from "../../draft/board/player-card";
import { CountryFlag } from "../../draft/country-flag";
import { useSeriesOptions } from "../../draft/session";
import { levelColor, levelOf } from "../../level-scale";
import { useContentDatabase } from "../season";
import { dpmOf, kdaRatio, type TeamProfile } from "./team-text";

// The roster with each player's season: photo (silhouette without one), flag,
// role, level on the shared color scale, games, K/D/A per game and DPM.

type Player = TeamProfile["players"][number];
type Line = TeamProfile["stats"]["players"][number];
type Row = Player & { line: Line | undefined };

export function TeamRoster({
	profile,
	sessionId,
}: {
	profile: TeamProfile;
	sessionId: number;
}) {
	const { t, i18n } = useTranslation();
	const { champions } = useSeriesOptions();
	const database = useContentDatabase(sessionId);
	const cards = useMemo(
		() =>
			new Map<string, DatabasePlayer>(
				(database.data ? databasePlayers(database.data) : []).map((player) => [
					player.id,
					player,
				]),
			),
		[database.data],
	);
	const comparable = useMemo(() => [...cards.values()], [cards]);
	const championNames = useMemo(
		() => new Map(champions.map((c) => [c.id, c.name])),
		[champions],
	);
	const [open, setOpen] = useState<OpenPlayer | null>(null);
	// Only a career's session answers the stats; a tournament's does not.
	const career = useCareerSession();
	const stats = career ? { sessionId, career: true } : undefined;
	const rows = useMemo<Row[]>(
		() =>
			[...profile.players]
				.sort((a, b) => Number(a.sub) - Number(b.sub))
				.map((player) => ({
					...player,
					line: profile.stats.players.find((line) => line.player === player.id),
				})),
		[profile],
	);
	const columns = useMemo<DataTableColumn<Row>[]>(
		() => [
			{
				id: "player",
				header: t("competition.team.column.player"),
				value: (row) => row.handle,
				cell: (row) => (
					<span className="inline-flex max-w-full items-center gap-2 align-middle">
						<PlayerPortrait
							id={row.id}
							handle={row.handle}
							size="h-[clamp(30px,5vh,44px)] w-[clamp(24px,4vh,35px)]"
						/>
						<CountryFlag country={row.nationality} />
						<CellText>
							<span className="font-semibold">{row.handle}</span>
						</CellText>
						{row.sub && (
							<PlayerStatusIcon status="substitute" role={row.role} size={16} />
						)}
					</span>
				),
			},
			{
				id: "role",
				header: t("market.column.role"),
				value: (row) => row.role,
				cell: (row) => (
					<span className="inline-flex items-center gap-1.5 align-middle">
						<GameRoleIcon role={row.role} size={16} />
						{t(`market.role.${row.role}`)}
					</span>
				),
				width: "7.5rem",
			},
			{
				id: "level",
				header: t("competition.team.column.rating"),
				value: (row) => row.level,
				cell: (row) => {
					const level = levelOf(row.level);
					return (
						<span className={`font-semibold ${levelColor[level]}`}>
							{row.level}
							<span className="sr-only">
								{" "}
								{t(`draft.board.level.${level}`)}
							</span>
						</span>
					);
				},
				numeric: true,
				width: "4.5rem",
			},
			{
				id: "games",
				header: t("competition.standings.column.games"),
				value: (row) => row.line?.games ?? 0,
				numeric: true,
				width: "4.5rem",
			},
			{
				id: "kda",
				header: t("competition.team.column.kda"),
				value: (row) => (row.line ? ratioOf(row.line) : -1),
				cell: (row) => {
					const { line } = row;
					return line ? (
						<Tooltip content={`${line.kills}/${line.deaths}/${line.assists}`}>
							<span>{kdaRatio(line, i18n.language)}</span>
						</Tooltip>
					) : (
						"—"
					);
				},
				numeric: true,
				width: "8rem",
			},
			{
				id: "dpm",
				header: t("draft.result.stats.dpm"),
				value: (row) => (row.line && dpmOf(row.line)) ?? -1,
				cell: (row) => (row.line && dpmOf(row.line)) ?? "–",
				numeric: true,
				width: "5rem",
			},
		],
		[t, i18n.language],
	);
	return (
		<>
			<DataTable
				className="min-h-0 flex-1"
				rowHeight="h-[clamp(36px,6vh,52px)]"
				label={t("competition.team.roster")}
				data={rows}
				columns={columns}
				getRowId={(row) => row.id}
				filterable={false}
				emptyText={t("competition.team.empty")}
				locale={i18n.language}
				onRowActivate={(row) => {
					const player = cards.get(row.id);
					if (player)
						setOpen({
							player,
							trigger:
								document.activeElement instanceof HTMLElement
									? document.activeElement
									: null,
						});
				}}
				rowActionLabel={() => t("database.openCard")}
			/>
			{open && (
				<PlayerDialog
					key={open.player.id}
					open={open}
					players={comparable}
					averages={database.data?.averages ?? []}
					championNames={championNames}
					stats={stats}
					onClose={() => setOpen(null)}
				/>
			)}
		</>
	);
}

/** Sorts KDA by (kills + assists) per death. */
const ratioOf = ({ kills, deaths, assists }: Line) =>
	(kills + assists) / Math.max(deaths, 1);
