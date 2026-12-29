import type { Translate } from "@rift-legends/i18n";
import {
	CellText,
	type DataTableColumn,
} from "@rift-legends/ui-kit/components/data-table";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { type ReactNode, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../assets/league-logo";
import {
	type CellFilterKey,
	usePlayerColumns,
} from "../database/player-columns";
import { PlayerPortrait } from "../draft/board/player-card";
import { CountryFlag } from "../draft/country-flag";
import { type ListedTerms, type MarketRow, valueCentre } from "../market-rows";
import { ValueText } from "./value-text";

type Column = DataTableColumn<MarketRow>;
type Termed = { readonly market?: ListedTerms };

export const FlaggedName = ({
	row,
}: {
	row: Pick<MarketRow, "id" | "handle" | "nationality">;
}) => (
	<span className="inline-flex max-w-full items-center gap-2 align-middle font-semibold">
		<PlayerPortrait id={row.id} handle={row.handle} size="h-[22px] w-[18px]" />
		<CountryFlag country={row.nationality} />
		<CellText>{row.handle}</CellText>
	</span>
);

export const LeagueMark = ({ league }: { league: string }) => (
	<Tooltip content={league}>
		<span className="inline-flex align-middle">
			<LeagueLogo id={league} name={league} />
		</span>
	</Tooltip>
);

/**
 * A row that is here for a second position says it beside the first (plan 50,
 * U3): the icon of the first stays and its name goes, or both would not fit.
 */
const RoleCell = ({ children }: { children: ReactNode }) => (
	<span className="[&>button:not(:last-child)_[data-cell-text]]:sr-only">
		{children}
	</span>
);

export function Free() {
	const { t } = useTranslation();
	return (
		<span className="font-semibold text-good">{t("market.status.free")}</span>
	);
}

/** The club as the Database tells it, «Libre», or who is for sale. */
function ClubCell({ row, club }: { row: MarketRow; club: ReactNode }) {
	const { t } = useTranslation();
	if (row.team === null) return <Free />;
	if (row.market?.status !== "listed") return club;
	return (
		<span className="flex items-center gap-2">
			<span className="min-w-0">{club}</span>
			<span className="shrink-0 border border-warn px-1 text-[12px] text-warn leading-tight">
				{t("market.status.listed")}
			</span>
		</span>
	);
}

/** The year it ends, which stands out when it is this one. */
function ContractEnd({ row, season }: { row: Termed; season: number }) {
	const { t } = useTranslation();
	const until = row.market?.contract?.untilSeason;
	if (until !== season) return until;
	return (
		<span className="font-semibold text-warn">
			{until}
			<span className="sr-only">, {t("market.contract.endsNow")}</span>
		</span>
	);
}

/** The value, and the year the contract ends, of a player or of the staff. */
export const termColumns = <Row extends Termed>(
	t: Translate,
	season: number,
): readonly [value: DataTableColumn<Row>, contract: DataTableColumn<Row>] => [
	{
		id: "value",
		header: t("market.column.value"),
		value: ({ market }) => (market ? valueCentre(market.value) : null),
		cell: ({ market }) => market && <ValueText range={market.value} />,
		numeric: true,
		descFirst: true,
		width: "7.25rem",
	},
	{
		id: "contract",
		header: t("market.column.contract"),
		value: ({ market }) => market?.contract?.untilSeason ?? null,
		cell: (row) => <ContractEnd row={row} season={season} />,
		numeric: true,
		width: "4.875rem",
	},
];

/**
 * The columns of the players in a career's Market (plan 17, J1): those of the
 * Database, with the flag by the name and only the logo of the league, plus the
 * value and the year the contract ends. Without a `season` there is no career,
 * and they are the Database's. Keep `onFilter` stable.
 */
export function useMarketColumns(
	season: number | undefined,
	onFilter: (key: CellFilterKey, player: MarketRow) => void,
) {
	const { t } = useTranslation();
	const { columns } = usePlayerColumns(onFilter);
	return useMemo((): readonly Column[] => {
		if (season === undefined) return columns;
		const club = columns.find(({ id }) => id === "team")?.cell;
		const role = columns.find(({ id }) => id === "role")?.cell;
		// They add up to what a window of 1280 px leaves beside the panel.
		const own: Readonly<Record<string, Partial<Column>>> = {
			player: {
				width: "8.375rem",
				cell: (row) => <FlaggedName row={row} />,
			},
			age: { width: "3.25rem" },
			role: {
				width: "6.25rem",
				cell: (row) => <RoleCell>{role?.(row)}</RoleCell>,
			},
			team: {
				width: "8.75rem",
				value: (row) =>
					row.team === null ? t("market.status.free") : row.teamName,
				cell: (row) => <ClubCell row={row} club={club?.(row)} />,
			},
			league: {
				width: "4rem",
				numeric: true,
				cell: ({ league }) => league && <LeagueMark league={league} />,
			},
			rating: { width: "3.75rem", descFirst: true },
		};
		return [
			...columns
				.filter(({ id }) => id !== "nationality")
				.map((column) => ({ ...column, ...own[column.id] })),
			...termColumns<MarketRow>(t, season),
		];
	}, [t, columns, season]);
}
