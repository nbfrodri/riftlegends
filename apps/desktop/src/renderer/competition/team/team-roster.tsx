import { ROLES } from "@rift-legends/contracts";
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
import { useCareerSession, useGameDate } from "../../careers/career-session";
import { CoreErrorMessage } from "../../core";
import {
	type DatabasePlayer,
	databasePlayers,
} from "../../database/database-filters";
import { type OpenPlayer, PlayerDialog } from "../../database/player-dialog";
import { PlayerPortrait } from "../../draft/board/player-card";
import { CountryFlag } from "../../draft/country-flag";
import { useSeriesOptions } from "../../draft/session";
import { levelColor, levelOf } from "../../level-scale";
import { PlayerAge, playerAge } from "../../player-age";
import { useContentDatabase } from "../season";
import { dpmOf, kdaRatio, type TeamProfile } from "./team-text";

// The roster with each player's season: photo (silhouette without one), flag,
// role, level on the shared color scale, games, K/D/A per game and DPM.

type Player = TeamProfile["players"][number];
type Line = TeamProfile["stats"]["players"][number];
type Row = Player & { birthDate?: string | undefined; line: Line | undefined };

export function TeamRoster({
	profile,
	sessionId,
	squad = false,
}: {
	profile: TeamProfile;
	sessionId: number;
	squad?: boolean;
}) {
	const { t, i18n } = useTranslation();
	const date = useGameDate();
	const { champions, teams } = useSeriesOptions();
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
	const rows = useMemo<Row[]>(() => {
		// A listed substitute can start when their position has no starter.
		const starters = new Set(
			teams
				.find((team) => team.id === profile.team.id)
				?.players.map((player) => player.id),
		);
		const roster = squad
			? comparable
					.filter((player) => player.team === profile.team.id)
					.map((player) => ({ ...player, sub: !starters.has(player.id) }))
			: [...profile.players];
		return roster
			.sort(
				(a, b) =>
					Number(a.sub) - Number(b.sub) ||
					ROLES.indexOf(a.role) - ROLES.indexOf(b.role),
			)
			.map((player) => ({
				...player,
				line: profile.stats.players.find((line) => line.player === player.id),
			}));
	}, [profile, comparable, squad, teams]);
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
						{!squad && <Position row={row} />}
						<CountryFlag country={row.nationality} />
						<CellText>
							<span className="font-semibold">{row.handle}</span>
						</CellText>
						{squad && row.sub && (
							<PlayerStatusIcon status="substitute" role={row.role} size={20} />
						)}
					</span>
				),
			},
			// Beside the series there is no room for it: the icon goes with the name.
			...(squad
				? [
						{
							id: "role",
							header: t("market.column.role"),
							value: (row: Row) => row.role,
							cell: (row: Row) => (
								<span className="inline-flex items-center gap-1.5 align-middle">
									<GameRoleIcon role={row.role} size={16} />
									{t(`market.role.${row.role}`)}
								</span>
							),
							width: "7.5rem",
						},
						{
							id: "age",
							header: t("database.column.age"),
							value: (row: Row) =>
								playerAge(row.birthDate, date) ?? Number.MAX_SAFE_INTEGER,
							cell: (row: Row) => <PlayerAge birthDate={row.birthDate} />,
							numeric: true,
							width: "5.25rem",
						},
					]
				: []),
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
				header: squad
					? t("stats.leaders.games")
					: t("competition.standings.column.games"),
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
		[t, i18n.language, squad, date],
	);
	if (squad && database.error)
		return <CoreErrorMessage error={database.error} />;
	if (squad && !database.data) return <p role="status">{t("draft.loading")}</p>;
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

/** The player's position as an icon; a substitute's also says so. */
export function Position({ row }: { row: Pick<Row, "role" | "sub"> }) {
	const { t } = useTranslation();
	return (
		<>
			{row.sub ? (
				<PlayerStatusIcon status="substitute" role={row.role} size={20} />
			) : (
				<Tooltip content={t(`market.role.${row.role}`)}>
					<span className="inline-flex shrink-0">
						<GameRoleIcon role={row.role} size={16} />
					</span>
				</Tooltip>
			)}
			<span className="sr-only">{t(`market.role.${row.role}`)}</span>
		</>
	);
}

/** Sorts KDA by (kills + assists) per death. */
const ratioOf = ({ kills, deaths, assists }: Line) =>
	(kills + assists) / Math.max(deaths, 1);
