import {
	PLAYER_STATS,
	type PlayerStatLine,
	ROLES,
	type Role,
	type TeamStatLine,
} from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import {
	CellText,
	DataTable,
	type DataTableColumn,
} from "@rift-legends/ui-kit/components/data-table";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@rift-legends/ui-kit/components/select";
import { type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../assets/game-role-icon";
import { LeagueLogo } from "../assets/league-logo";
import { competitionLogoId } from "../competition/names";
import { LEAGUES } from "../draft/setup-screen";
import { EstimatedText } from "../estimated-mark";
import type { DatabasePlayer } from "./database-filters";
import { TeamCell } from "./player-columns";
import { type ShownStat, STAT_GROUPS, type StatGroup } from "./stat-format";
import { StatSeasonSelect } from "./stat-season-select";
import { type StatSeason, useStatText } from "./stat-text";
import { StatsError } from "./stats-error";
import {
	useCareerTeam,
	usePreviousYear,
	useStatLeaders,
	useStatSeasons,
	useStatsSource,
} from "./stats-queries";
import { TeamLeaders } from "./team-leaders";

// «Líderes» in the Database (plan 42, E9, §3.7): the players of a league and
// season with 8 games or more, by role. A segmented control picks the group
// of columns, so the table fits at 1280×720 beside the career's sidebar; a
// header sorts the best first, and a row opens the player's card.

const ALL_ROLES = "all";

/** The id of a line: a player can play two roles in a league. */
const lineId = (line: PlayerStatLine) => `${line.player}\u0000${line.role}`;

export function LeadersView({
	seasons,
	previousYear,
	season,
	onSeasonChange,
	leagues,
	league,
	onLeagueChange,
	roleFilter,
	onRoleChange,
	lines,
	teamLines,
	teamNames,
	view = "players",
	onViewChange,
	players,
	onOpen,
}: {
	seasons: readonly StatSeason[];
	previousYear: number | null;
	season: StatSeason;
	onSeasonChange: (season: StatSeason) => void;
	/** Leagues, then the internationals of a career season. */
	leagues: readonly string[];
	league: string;
	onLeagueChange: (league: string) => void;
	/** `null` for every role. */
	roleFilter: Role | null;
	onRoleChange: (role: Role | null) => void;
	/** `undefined` while they load. */
	view?: "players" | "teams";
	onViewChange?: (value: "players" | "teams") => void;
	teamLines?: readonly TeamStatLine[] | undefined;
	teamNames?: ReadonlyMap<string, string>;
	lines: readonly PlayerStatLine[] | undefined;
	/** The players of the content, by id: who has a card. */
	players: ReadonlyMap<string, DatabasePlayer>;
	onOpen: (
		player: DatabasePlayer,
		trigger: HTMLElement | null,
		line: PlayerStatLine,
	) => void;
}) {
	const { t, i18n } = useTranslation();
	const text = useStatText(season);
	const [group, setGroup] = useState<StatGroup>("lane");
	const columns = useLeaderColumns(season, group, roleFilter === null, players);
	const shown = useMemo(
		() => [...(lines ?? [])].sort((a, b) => b.games - a.games),
		[lines],
	);
	const rows = view === "teams" ? teamLines : lines;
	const leagueItems = leagues.map((id) => ({
		value: id,
		label: text.league(id),
		icon: <LeagueLogo id={competitionLogoId(id)} name={text.league(id)} />,
	}));
	const roleItems = [
		{
			value: ALL_ROLES,
			label: t("stats.leaders.allRoles"),
			icon: undefined as ReactNode,
		},
		...ROLES.map((value) => ({
			value,
			label: t(`market.role.${value}`),
			icon: (<GameRoleIcon role={value} size={16} />) as ReactNode,
		})),
	];
	const chosenRole = roleItems.find(
		(item) => item.value === (roleFilter ?? ALL_ROLES),
	);

	return (
		<section
			aria-label={t("database.tab.leaders")}
			className="flex min-h-0 flex-1 flex-col gap-2"
		>
			<div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px]">
				<StatSeasonSelect
					seasons={seasons}
					previousYear={previousYear}
					season={season}
					onChange={onSeasonChange}
					className="min-w-[11rem]"
				/>
				<Select
					items={leagueItems}
					value={league}
					onValueChange={(value) => value && onLeagueChange(value)}
				>
					<SelectTrigger
						aria-label={t("database.column.league")}
						icon={leagueItems.find((item) => item.value === league)?.icon}
						className="min-w-[8.5rem]"
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{leagueItems.map(({ value, label, icon }) => (
							<SelectItem key={value} value={value} icon={icon}>
								{label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				{onViewChange && (
					<SegmentedControl
						label={t("stats.leaders.label")}
						value={view}
						onChange={onViewChange}
						options={[
							{ value: "players", label: t("database.tab.players") },
							{ value: "teams", label: t("database.tab.teams") },
						]}
					/>
				)}
				{view === "players" && (
					<>
						<Select
							items={roleItems}
							value={roleFilter ?? ALL_ROLES}
							onValueChange={(value) =>
								value &&
								onRoleChange(
									value === ALL_ROLES
										? null
										: (ROLES.find((option) => option === value) ?? null),
								)
							}
						>
							<SelectTrigger
								aria-label={t("stats.leaders.role")}
								icon={chosenRole?.icon}
								className="min-w-[9rem]"
							>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{roleItems.map(({ value, label, icon }) => (
									<SelectItem key={value} value={value} icon={icon}>
										{label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						<SegmentedControl
							label={t("stats.leaders.columns")}
							value={group}
							onChange={setGroup}
							options={STAT_GROUPS.map(([value]) => ({
								value,
								label: t(`stats.group.${value}`),
							}))}
							className="ml-auto"
						/>
					</>
				)}
			</div>
			{rows && rows.length === 0 ? (
				<div className="flex flex-1 flex-col items-center justify-center gap-3 bg-panel text-center">
					{season === "previous" ? (
						<p className="text-muted">{t("stats.empty.previous")}</p>
					) : (
						<>
							<p className="text-muted">
								{view === "teams"
									? t("stats.teams.empty", { league: text.league(league) })
									: t("stats.leaders.empty", { league: text.league(league) })}
							</p>
							<Button
								variant="secondary"
								onClick={() => onSeasonChange("previous")}
							>
								{t("stats.leaders.showPrevious")}
							</Button>
						</>
					)}
				</div>
			) : view === "teams" ? (
				<TeamLeaders season={season} lines={teamLines} names={teamNames} />
			) : (
				<DataTable
					className="min-h-0 flex-1"
					label={t("stats.leaders.label")}
					data={shown}
					columns={columns}
					getRowId={lineId}
					filterLabel={t("market.filter.label")}
					filterPlaceholder={t("stats.leaders.search")}
					filterClearLabel={t("search.clear")}
					emptyText={t("stats.leaders.noMatch")}
					countLabel={(shown, total, filtered) =>
						filtered
							? t("stats.leaders.count", { shown, total })
							: t("stats.leaders.all", { shown })
					}
					locale={i18n.language}
					onRowActivate={(line) => {
						const player = players.get(line.player);
						if (player)
							onOpen(
								player,
								document.activeElement instanceof HTMLElement
									? document.activeElement
									: null,
								line,
							);
					}}
					rowActionLabel={(line) =>
						players.has(line.player) ? t("stats.leaders.openCard") : ""
					}
				/>
			)}
		</section>
	);
}

/** Player, role (with every role), team, games and the group's stats. */
function useLeaderColumns(
	season: StatSeason,
	group: StatGroup,
	withRole: boolean,
	players: ReadonlyMap<string, DatabasePlayer>,
) {
	const { t } = useTranslation();
	const text = useStatText(season);
	return useMemo<DataTableColumn<PlayerStatLine>[]>(() => {
		const stats: readonly ShownStat[] =
			STAT_GROUPS.find(([id]) => id === group)?.[1] ?? [];
		const team = (line: PlayerStatLine) => players.get(line.player);
		return [
			{
				id: "player",
				header: t("market.column.player"),
				value: (line) => team(line)?.handle ?? line.player,
				cell: (line) => (
					<span className="font-semibold">
						{team(line)?.handle ?? line.player}
					</span>
				),
				width: "9rem",
			},
			...(withRole
				? [
						{
							id: "role",
							header: t("market.column.role"),
							value: (line: PlayerStatLine) => t(`market.role.${line.role}`),
							cell: (line: PlayerStatLine) => (
								<span className="inline-flex max-w-full items-center gap-2 align-middle">
									<GameRoleIcon role={line.role} size={16} />
									<CellText>{t(`market.role.${line.role}`)}</CellText>
								</span>
							),
							width: "6rem",
						},
					]
				: []),
			{
				id: "team",
				header: t("market.column.team"),
				value: (line) => team(line)?.teamName ?? null,
				cell: (line) => {
					const player = team(line);
					return player ? (
						<TeamCell id={player.team} name={player.teamName} />
					) : null;
				},
				width: "8.5rem",
			},
			{
				id: "games",
				header: t("stats.leaders.games"),
				value: (line) => line.games,
				numeric: true,
				descFirst: true,
				width: "4.5rem",
			},
			...stats.map((stat): DataTableColumn<PlayerStatLine> => {
				const why = text.estimated(stat);
				const note = why && `* ${t("draft.board.estimated")}: ${why}`;
				return {
					id: stat,
					header: text.abbreviation(stat),
					headerHelp: {
						heading: text.name(stat),
						content: [text.formula(stat), note].filter(Boolean).join(" "),
					},
					value: (line) => line.stats[stat].value,
					cell: (line) => {
						const { value } = line.stats[stat];
						const figure = text.format(stat, value);
						return note && value !== null ? (
							<EstimatedText hanging why={note} focusable={false}>
								{figure}
							</EstimatedText>
						) : (
							figure
						);
					},
					numeric: true,
					descFirst: PLAYER_STATS[stat].better !== "low",
					width: "5.25rem",
				};
			}),
		];
	}, [t, text, group, withRole, players]);
}

/**
 * The «Líderes» tab: its filters and the leaders they ask for. It opens on the
 * season in play in a career, in the user's league, and on last season's LCK
 * outside one; a row opens the card on the same season's stats.
 */
export function StatLeaders({
	players,
	teams,
	onOpen,
}: {
	players: readonly DatabasePlayer[];
	teams: readonly { id: string; name?: string; league?: string | undefined }[];
	onOpen: (
		player: DatabasePlayer,
		trigger: HTMLElement | null,
		season: StatSeason,
		line: PlayerStatLine,
	) => void;
}) {
	const source = useStatsSource();
	const seasons = useStatSeasons(source);
	const mine = useCareerTeam(source);
	const [chosenSeason, setSeason] = useState<StatSeason>();
	const [chosenLeague, setLeague] = useState<string>();
	const [view, setView] = useState<"players" | "teams">("players");
	const [role, setRole] = useState<Role | null>(null);
	const season = chosenSeason ?? seasons.current ?? "previous";
	const leagues =
		season === "previous" || seasons.competitions.length === 0
			? LEAGUES
			: seasons.competitions;
	const home = teams.find((team) => team.id === mine.team)?.league;
	const league =
		[chosenLeague, home].find(
			(id): id is string => id !== undefined && leagues.includes(id),
		) ??
		leagues[0] ??
		"";
	const leaders = useStatLeaders(source, season, league, role, view);
	const previousYear = usePreviousYear(source, players[0]?.id);
	const byId = useMemo(
		() => new Map(players.map((player) => [player.id, player])),
		[players],
	);
	const failure =
		seasons.failure ?? mine.failure ?? leaders.failure ?? previousYear.failure;
	if (failure) return <StatsError {...failure} />;
	return (
		<LeadersView
			seasons={seasons.seasons}
			previousYear={previousYear.year}
			season={season}
			onSeasonChange={setSeason}
			leagues={leagues}
			league={league}
			onLeagueChange={setLeague}
			roleFilter={role}
			onRoleChange={setRole}
			view={view}
			onViewChange={setView}
			teamLines={leaders.teams}
			teamNames={new Map(teams.map(({ id, name }) => [id, name ?? id]))}
			lines={leaders.lines}
			players={byId}
			onOpen={(player, trigger, line) => onOpen(player, trigger, season, line)}
		/>
	);
}
