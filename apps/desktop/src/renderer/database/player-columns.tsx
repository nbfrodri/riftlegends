import {
	CellText,
	type DataTableColumn,
} from "@rift-legends/ui-kit/components/data-table";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { type ReactNode, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../assets/game-role-icon";
import { LeagueLogo } from "../assets/league-logo";
import { useGameDate } from "../careers/career-session";
import { PlayerPortrait } from "../draft/board/player-card";
import { CountryFlag } from "../draft/country-flag";
import { TeamCrest } from "../draft/team-crest";
import { levelColor, levelOf } from "../level-scale";
import { PlayerAge, playerAge } from "../player-age";
import type { DatabasePlayer } from "./database-filters";
import { SecondaryRoleNote } from "./player-positions";

// The player columns of the Database (#443) and the Market (#719).

type Person = Pick<
	DatabasePlayer,
	| "id"
	| "handle"
	| "nationality"
	| "team"
	| "teamName"
	| "league"
	| "birthDate"
	| "level"
>;

export function TeamCell({ id, name }: { id: string | null; name: string }) {
	const { t } = useTranslation();
	if (id === null) return <CellText>{t("status.freeAgent")}</CellText>;
	return (
		<span className="inline-flex max-w-full items-center gap-2 align-middle">
			<TeamCrest id={id} name={name} className="size-5 shrink-0" />
			<CellText>{name}</CellText>
		</span>
	);
}

function LeagueCell({ league }: { league?: string | undefined }) {
	if (!league) return null;
	return (
		<span className="inline-flex max-w-full items-center gap-2 align-middle">
			<span aria-hidden="true" className="shrink-0">
				<LeagueLogo id={league} name={league} />
			</span>
			<CellText>{league}</CellText>
		</span>
	);
}

/** A small button in a cell that filters the table by that cell's value. */
export function CellFilter(props: {
	label: string;
	onClick: () => void;
	children: ReactNode;
}) {
	return (
		<Tooltip content={props.label}>
			{/* Rows move with the arrow keys; the panel offers the same filters by keyboard. */}
			<button
				type="button"
				tabIndex={-1}
				onClick={(event) => {
					// The row opens the player card on a click.
					event.stopPropagation();
					props.onClick();
				}}
				className="press -mx-1 inline-flex max-w-full cursor-pointer items-center gap-2 rounded-control px-1 align-middle hover:bg-panel hover:text-action"
			>
				{props.children}
			</button>
		</Tooltip>
	);
}

export type CellFilterKey = "role" | "team";

/**
 * Player, nationality, age, role, team, league and rating. With `onFilter`
 * the role and team cells filter the table by their value (#385); keep it
 * stable, or the columns are rebuilt on every render.
 */
export function usePlayerColumns(
	onFilter?: (key: CellFilterKey, player: DatabasePlayer) => void,
) {
	const { t } = useTranslation();
	// Stable, or every render would mount the cells again and lose the focus.
	const role = useMemo<DataTableColumn<DatabasePlayer>>(
		() => ({
			id: "role",
			header: t("market.column.role"),
			value: (player) => t(`market.role.${player.role}`),
			cell: (player) => (
				<span className="inline-flex max-w-full items-center gap-2 align-middle">
					<GameRoleIcon role={player.role} size={16} />
					<CellText>{t(`market.role.${player.role}`)}</CellText>
				</span>
			),
			// Room for the secondary positions the role filter looks for.
			width: "8.5rem",
		}),
		[t],
	);
	return usePersonColumns(
		t("market.column.player"),
		role,
		onFilter,
		secondaryRoleNote,
	);
}

const secondaryRoleNote = (player: DatabasePlayer) => (
	<SecondaryRoleNote player={player} />
);

/**
 * The columns of a table of people; `role` and `roleNote`, what follows the
 * role outside its filter button, must keep their identity.
 */
export function usePersonColumns<P extends Person>(
	title: string,
	role: DataTableColumn<P>,
	onFilter?: (key: CellFilterKey, player: P) => void,
	roleNote?: (player: P) => ReactNode,
) {
	const { t, i18n } = useTranslation();
	// The date the age cells show, so the sort matches them (#1298).
	const date = useGameDate();
	const language = i18n.language;
	const countries = useMemo(
		() => new Intl.DisplayNames(language, { type: "region", fallback: "code" }),
		[language],
	);
	const country = useCallback(
		(code?: string) => (code ? (countries.of(code) ?? code) : ""),
		[countries],
	);
	const columns = useMemo<DataTableColumn<P>[]>(() => {
		const filterable = (
			key: CellFilterKey,
			player: P,
			value: string,
			content: ReactNode,
		) =>
			onFilter ? (
				<CellFilter
					label={t("market.filterBy", { value })}
					onClick={() => onFilter(key, player)}
				>
					{content}
				</CellFilter>
			) : (
				content
			);
		return [
			{
				id: "player",
				header: title,
				value: (player) => player.handle,
				cell: (player) => (
					<span className="inline-flex max-w-full items-center gap-2 align-middle font-semibold">
						<PlayerPortrait
							id={player.id}
							handle={player.handle}
							size="h-[22px] w-[18px]"
						/>
						<CellText>{player.handle}</CellText>
					</span>
				),
				width: "8rem",
			},
			{
				id: "nationality",
				header: t("database.column.nationality"),
				value: (player) => country(player.nationality),
				cell: (player) => (
					<span className="inline-flex max-w-full items-center gap-2 align-middle">
						<CountryFlag country={player.nationality} />
						<CellText>{country(player.nationality)}</CellText>
					</span>
				),
				width: "7.25rem",
			},
			{
				id: "age",
				header: t("database.column.age"),
				// Unknown ages sort last when ascending.
				value: (player) =>
					playerAge(player.birthDate, date) ?? Number.MAX_SAFE_INTEGER,
				cell: (player) => <PlayerAge birthDate={player.birthDate} />,
				numeric: true,
				width: "5.25rem",
			},
			{
				...role,
				cell: (player) => (
					<>
						{filterable(
							"role",
							player,
							String(role.value(player)),
							role.cell?.(player),
						)}
						{roleNote?.(player)}
					</>
				),
			},
			{
				id: "team",
				header: t("market.column.team"),
				value: (player) => player.teamName,
				cell: (player) =>
					player.team === null ? (
						<TeamCell id={null} name="" />
					) : (
						filterable(
							"team",
							player,
							player.teamName,
							<TeamCell id={player.team} name={player.teamName} />,
						)
					),
				width: "9.5rem",
			},
			{
				id: "league",
				header: t("database.column.league"),
				value: (player) => player.league ?? "",
				cell: (player) => <LeagueCell league={player.league} />,
				width: "5.5rem",
			},
			{
				id: "rating",
				header: t("market.column.rating"),
				value: (player) => player.level,
				cell: (player) => {
					const level = levelOf(player.level);
					return (
						<span className={`font-semibold ${levelColor[level]}`}>
							{player.level}
							<span className="sr-only">
								{" "}
								{t(`draft.board.level.${level}`)}
							</span>
						</span>
					);
				},
				numeric: true,
				width: "4.75rem",
			},
		];
	}, [t, country, onFilter, date, title, role, roleNote]);
	return { columns, country };
}
