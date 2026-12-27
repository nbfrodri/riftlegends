import { type CareerOverview, CONTRACT_VERSION } from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import {
	CellText,
	DataTable,
	type DataTableColumn,
} from "@rift-legends/ui-kit/components/data-table";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type LucideIcon, MessageCircle, Tag } from "lucide-react";
import { type RefObject, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Position } from "../competition/team/team-roster";
import { CoreErrorMessage, useCoreQuery } from "../core";
import { useContentDatabase } from "../database/content-database";
import { usePlayerCard } from "../database/player-card";
import { PlayerPortrait } from "../draft/board/player-card";
import { EstimatedText } from "../estimated-mark";
import { useMarketOverview, useMarketRows } from "../market/market-data";
import { percent, placeOn, UsualRow } from "../market/usual-range";
import { useUntil } from "../market/window-text";
import { type MarketRow, type MarketTerms, valueCentre } from "../market-rows";
import { useMoney } from "../money";
import { useFinances } from "./finances";
import { WageSummary } from "./wage-summary";

// Squad > Contracts (plan 15, N1 to N5; #1890): what each player of the
// user's earns, until when, what he is worth and what takes him away. Nothing
// is signed here: a row opens his card on «Contrato».

type Row = MarketRow & { readonly market: MarketTerms };
type Requests = NonNullable<CareerOverview["requests"]>;

/** The seasons drawn, as many as a contract can last. */
const SEASONS = 3;
/** With more players than this, the rows are at their lowest. */
const FEW = 7;

/** Whoever ends first, and then whoever earns the most (N1). */
const byEnd = (a: Row, b: Row) =>
	(a.market.contract?.untilSeason ?? 0) -
		(b.market.contract?.untilSeason ?? 0) ||
	(b.market.contract?.salary ?? 0) - (a.market.contract?.salary ?? 0);

const highest = (amounts: readonly number[]) => Math.max(1, ...amounts);

export function SquadContracts({
	team,
	session,
	fallback,
}: {
	team: string;
	session: number;
	/** Gets the focus once whoever opened the card has left the club. */
	fallback: RefObject<HTMLElement | null>;
}) {
	const { t, i18n } = useTranslation();
	const content = useContentDatabase();
	const { setOpen, card } = usePlayerCard(content, fallback);
	const market = useMarketRows(content.players);
	const finances = useFinances(session);
	const overview = useMarketOverview();
	const career = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.overview",
			sessionId: session,
			params: {},
		},
		{ affectedBy: () => false },
	);
	const rows = useMemo(
		() =>
			market.rows
				.filter((row): row is Row => row.team === team && !!row.market)
				.sort(byEnd),
		[market.rows, team],
	);
	const error =
		content.error ??
		market.error ??
		finances.error ??
		overview.error ??
		career.error;
	const open = useCallback(
		(player: Row, trigger: Element | null) =>
			setOpen({
				player,
				trigger: trigger instanceof HTMLElement ? trigger : null,
				view: "contract",
			}),
		[setOpen],
	);
	const columns = useContractColumns({
		rows,
		season: finances.data?.season ?? 0,
		requests: career.data?.requests,
		onRenew: open,
	});
	if (error) return <CoreErrorMessage error={error} />;
	if (!finances.data || !overview.data || !market.ready || !career.data)
		return <p role="status">{t("draft.loading")}</p>;
	return (
		<>
			<WageSummary finances={finances.data} overview={overview.data} />
			<DataTable
				className="min-h-0 flex-1"
				rowHeight={
					rows.length > FEW
						? "h-[clamp(36px,5.6vh,60px)]"
						: "h-[clamp(52px,9.4vh,96px)]"
				}
				label={t("career.squad.contracts")}
				data={rows}
				columns={columns}
				getRowId={(row) => row.id}
				filterable={false}
				emptyText={t("competition.team.empty")}
				locale={i18n.language}
				onRowActivate={(row) => open(row, document.activeElement)}
				rowActionLabel={() => t("database.openCard")}
			/>
			{card}
		</>
	);
}

function useContractColumns({
	rows,
	season,
	requests,
	onRenew,
}: {
	rows: readonly Row[];
	season: number;
	requests: Requests | undefined;
	/** Kept stable, as the rest: a new column mounts its cells again. */
	onRenew: (row: Row, trigger: Element) => void;
}): DataTableColumn<Row>[] {
	const { t } = useTranslation();
	return useMemo(() => {
		const topSalary = highest(
			rows.map(({ market }) => market.contract?.salary ?? 0),
		);
		const topValue = highest(
			rows.flatMap(({ market }) => [
				market.value.max,
				market.contract?.buyout ?? 0,
			]),
		);
		return [
			{
				id: "player",
				header: t("competition.team.column.player"),
				value: (row) => row.handle,
				cell: (row) => (
					<Name
						row={row}
						request={requests?.find(({ player }) => player === row.id)}
						season={season}
						large={rows.length <= FEW}
					/>
				),
				width: "13.5rem",
			},
			{
				id: "salary",
				header: t("contract.salary"),
				value: ({ market }) => market.contract?.salary ?? null,
				cell: ({ market }) => <Salary market={market} top={topSalary} />,
				descFirst: true,
				width: "12rem",
			},
			{
				id: "until",
				header: t("career.squad.until"),
				value: ({ market }) => market.contract?.untilSeason ?? null,
				cell: ({ market }) => <Until market={market} season={season} />,
				width: "12rem",
			},
			{
				id: "value",
				header: t("career.squad.worth"),
				value: ({ market }) => valueCentre(market.value),
				cell: ({ market }) => <Worth market={market} top={topValue} />,
				descFirst: true,
				width: "18rem",
			},
			{
				id: "renew",
				header: t("contract.act.renew"),
				action: true,
				value: () => null,
				cell: (row) => (
					<Button
						variant="secondary"
						aria-label={t("career.squad.renew", { handle: row.handle })}
						onClick={(event) => {
							event.stopPropagation();
							onRenew(row, event.currentTarget);
						}}
						className="w-full py-[5px] align-middle text-[14px]"
					>
						{t("contract.act.renew")}
					</Button>
				),
				width: "7.5rem",
			},
		];
	}, [t, rows, season, requests, onRenew]);
}

function Name({
	row,
	request,
	season,
	large,
}: {
	row: Row;
	request: Requests[number] | undefined;
	season: number;
	large: boolean;
}) {
	const { t } = useTranslation();
	const until = useUntil(season);
	return (
		<span className="flex items-center gap-2">
			<PlayerPortrait
				id={row.id}
				handle={row.handle}
				size={
					large
						? "h-[clamp(46px,8.3vh,86px)] w-[clamp(37px,6.6vh,69px)]"
						: "h-[clamp(32px,5vh,54px)] w-[clamp(26px,4vh,43px)]"
				}
			/>
			<CellText>
				<span className="font-semibold text-[15px]">{row.handle}</span>
			</CellText>
			<Position row={{ role: row.role, sub: false }} />
			<span className="ml-auto flex shrink-0 gap-1">
				{request && (
					<Sign
						icon={MessageCircle}
						label={t(`career.requests.${request.kind}`, { player: row.handle })}
						detail={until(request.until)}
					/>
				)}
				{row.market.status === "listed" && (
					<Sign
						icon={Tag}
						label={t("market.status.listed")}
						detail={t("contract.request.sellNote")}
					/>
				)}
			</span>
		</span>
	);
}

/** Something about him that waits for the user or was done by them. */
const Sign = ({
	icon: Icon,
	label,
	detail,
}: {
	icon: LucideIcon;
	label: string;
	detail: string;
}) => (
	<Tooltip heading={label} content={detail} focusable>
		<span
			role="img"
			aria-label={label}
			className="grid size-6 place-items-center bg-warn text-on-action"
		>
			<Icon size={15} aria-hidden="true" />
		</span>
	</Tooltip>
);

function Salary({ market, top }: { market: MarketTerms; top: number }) {
	const { money } = useMoney();
	const { contract } = market;
	if (!contract) return null;
	const { salary, estimated } = contract;
	return (
		<span className="flex items-center gap-3">
			<span className="w-[5.6em] shrink-0 text-right font-semibold text-[14px] tabular-nums">
				{estimated.includes("salary") ? (
					<EstimatedText hanging>{money(salary)}</EstimatedText>
				) : (
					money(salary)
				)}
			</span>
			<span aria-hidden="true" className="h-3 min-w-0 flex-1 bg-line/50">
				<i
					className="block h-full bg-spent"
					style={{ width: percent(placeOn(top)(salary)) }}
				/>
			</span>
		</span>
	);
}

/** A block for each season, the last one signed with its year. */
function Until({ market, season }: { market: MarketTerms; season: number }) {
	const { t } = useTranslation();
	const { contract } = market;
	if (!contract || contract.untilSeason < season)
		return <span className="text-muted">{t("contract.none")}</span>;
	const { untilSeason: until, estimated } = contract;
	const isGuess = estimated.includes("untilSeason");
	const ends = until === season;
	const said = ends ? t("contract.ends") : t("contract.until", { year: until });
	const blocks = Math.max(SEASONS, until - season + 1);
	return (
		<span className="flex gap-[3px]">
			{Array.from({ length: blocks }, (_, index) => season + index).map(
				(year) =>
					year === until ? (
						<Tooltip
							key={year}
							heading={said}
							content={isGuess ? t("staff.estimatedWhy") : ""}
						>
							<span
								className={cn(
									"grid h-7 flex-1 place-items-center font-bold text-[14px] text-on-action tabular-nums",
									ends ? "bg-warn" : "bg-action",
								)}
							>
								<span aria-hidden="true">
									{year}
									{isGuess && "*"}
								</span>
								<span className="sr-only">
									{said}
									{isGuess && ` (${t("staff.estimatedText")})`}
								</span>
							</span>
						</Tooltip>
					) : (
						<span
							key={year}
							aria-hidden="true"
							className={cn(
								"h-7 flex-1",
								year < until ? "bg-action/50" : "border border-line",
							)}
						/>
					),
			)}
		</span>
	);
}

function Worth({ market, top }: { market: MarketTerms; top: number }) {
	const { short } = useMoney();
	const { value, contract } = market;
	const clause = contract?.buyout ?? null;
	return (
		<UsualRow
			range={value}
			clause={clause}
			clauseText={
				clause !== null &&
				(contract?.estimated.includes("buyout") ? (
					<EstimatedText hanging>{short(clause)}</EstimatedText>
				) : (
					short(clause)
				))
			}
			top={top}
		/>
	);
}
