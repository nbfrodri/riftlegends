import type { CareerFinances } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { useActiveSeason } from "../competition/active-season";
import { useContentDatabase } from "../competition/season";
import { CoreErrorMessage } from "../core";
import { SeriesContentProvider } from "../draft/session";
import { EstimatedText } from "../estimated-mark";
import { useMoney } from "../money";
import { ContractsTable } from "./contracts-table";
import { useFinances, wageRoom } from "./finances";
import { Meter } from "./meter";
import { type MoneyLine, MoneyLines } from "./money-lines";
import { box, Panel } from "./panel";
import { useBudgetLines } from "./season-budget";

// Carrera > Finanzas (plan 30, U1; #1622), read only: what is left of the
// board's two limits and why, the year's income and spending by kind, and who
// earns what until when.

export function FinancesScreen() {
	const { t } = useTranslation();
	const { mine, data } = useActiveSeason();
	return (
		<section className="flex h-full min-h-0 flex-col gap-[clamp(10px,1.6vh,20px)] px-[clamp(14px,1.35vw,28px)] py-[clamp(14px,2.1vh,24px)]">
			<h1 className="font-bold font-display text-[clamp(24px,2.1vw,40px)] uppercase leading-none tracking-heading">
				{t("shell.nav.finances")}
			</h1>
			{mine && data ? (
				<SeriesContentProvider sessionId={data.sessionId}>
					<Finances sessionId={data.sessionId} />
				</SeriesContentProvider>
			) : (
				<p>{t("career.squad.noTeam")}</p>
			)}
		</section>
	);
}

function Finances({ sessionId }: { sessionId: number }) {
	const { t } = useTranslation();
	const finances = useFinances(sessionId);
	const database = useContentDatabase(sessionId);
	const error = finances.error ?? database.error;
	if (error) return <CoreErrorMessage error={error} />;
	if (!finances.data || !database.data)
		return <p role="status">{t("draft.loading")}</p>;
	const { data } = finances;
	return (
		<div className="grid min-h-0 flex-1 grid-cols-[minmax(0,4fr)_minmax(0,5fr)] gap-x-[clamp(12px,1.4vw,24px)]">
			<div className="flex min-h-0 min-w-0 flex-col gap-[clamp(10px,1.8vh,22px)]">
				<TransferBudget finances={data} />
				<Wages finances={data} />
				<Year finances={data} />
			</div>
			<ContractsTable
				team={data.team}
				contracts={data.contracts}
				database={database.data}
			/>
		</div>
	);
}

/** With every line of a busy year, both limits and the year still fit. */
const TIGHT = "short:gap-y-0.5 short:leading-tight";

/** Lines that say nothing are left out. */
const counted = (line: MoneyLine & { value: number }) => line.value !== 0;

/** What is left of a limit, as a figure and as a bar. */
function Limit({
	title,
	text,
	left,
	of,
	lines,
	children,
}: {
	title: string;
	text: string;
	left: number;
	of: number;
	lines: readonly MoneyLine[];
	children?: ReactNode;
}) {
	const over = left < 0;
	const share = of > 0 ? Math.round((Math.max(0, left) / of) * 10_000) : 0;
	return (
		<Panel title={title}>
			<div className={cn(box, "grid gap-[clamp(8px,1.4vh,14px)]")}>
				<div className="flex items-center gap-3">
					<b
						className={cn(
							"font-bold font-display text-[clamp(16px,1.4vw,22px)] leading-none tracking-[-0.03em] tabular-nums",
							over ? "text-bad" : "text-good",
						)}
					>
						{text}
					</b>
					<Meter label={title} value={share} text={text} fill="bg-good" />
				</div>
				{children}
				<MoneyLines lines={lines} className={TIGHT} />
			</div>
		</Panel>
	);
}

function TransferBudget({
	finances: { transferBudget, moved, reserved, left },
}: {
	finances: CareerFinances;
}) {
	const { t } = useTranslation();
	const { money, moneyParts } = useMoney();
	const parts = useBudgetLines()(transferBudget.parts);
	const flow = [
		["board", transferBudget.value],
		["sales", moved.sale],
		["spent", -(moved.transfer + moved.buyout + moved.release)],
		["reserved", -reserved.transfers],
	] as const;
	const amounts = moneyParts(flow, "board");
	const [board, ...rest] = flow.map(([key, value], i) => ({
		key,
		value,
		label: t(`career.finances.line.${key}`),
		amount: amounts[i],
		tone: key === "sales" ? ("good" as const) : undefined,
	}));
	return (
		<Limit
			title={t("career.finances.budget")}
			text={t("career.finances.left", { amount: money(left.transfers) })}
			left={left.transfers}
			of={transferBudget.value + moved.sale}
			lines={[
				...(board ? [board] : []),
				...(parts.length > 1
					? parts.map((part) => ({ ...part, part: true }))
					: []),
				...rest.filter(counted),
			]}
		/>
	);
}

function Wages({ finances }: { finances: CareerFinances }) {
	const { t } = useTranslation();
	const { money } = useMoney();
	const { wageCap, leagueCap, wages, reserved } = finances;
	const parts = useBudgetLines()(wageCap.parts);
	const { by, cap, left } = wageRoom(finances);
	const line = (
		key: "boardCap" | "leagueCap" | "signed" | "reserved",
		value: number,
	) => ({
		key,
		value,
		label: t(`career.finances.line.${key}`),
		amount: money(value) as ReactNode,
	});
	const league = leagueCap && line("leagueCap", leagueCap.value);
	return (
		<Limit
			title={t("career.finances.wages")}
			text={t(left < 0 ? "career.finances.over" : "career.finances.room", {
				amount: money(Math.abs(left)),
			})}
			left={left}
			of={cap}
			lines={[
				line("boardCap", wageCap.value),
				...(parts.length > 1
					? parts.map((part) => ({ ...part, part: true }))
					: []),
				...(league
					? [
							{
								...league,
								amount: leagueCap.estimated ? (
									<EstimatedText hanging>{league.amount}</EstimatedText>
								) : (
									league.amount
								),
							},
						]
					: []),
				line("signed", wages.value),
				...[line("reserved", reserved.wages)].filter(counted),
			]}
		>
			{(left < 0 || leagueCap) && (
				<p className="text-[13px] leading-snug">
					{left < 0
						? t("career.finances.overNote")
						: t(`career.finances.lower.${by}`)}
				</p>
			)}
		</Limit>
	);
}

/** What comes in and what goes out in the season, by kind. */
function Year({
	finances: { season, income, wages, moved },
}: {
	finances: CareerFinances;
}) {
	const { t } = useTranslation();
	const budgetLines = useBudgetLines();
	const { money, moneyParts } = useMoney();
	const spending = [
		["players", wages.parts.players],
		["staff", wages.parts.staff],
		["transfer", moved.transfer],
		["buyout", moved.buyout],
		["release", moved.release],
	] as const;
	const spent = moneyParts(spending);
	const sales = {
		key: "sales",
		value: moved.sale,
		label: t("career.finances.line.sales"),
		amount: money(moved.sale),
		tone: "good" as const,
	};
	return (
		<Panel title={t("career.finances.year", { year: season })}>
			<div
				className={cn(
					box,
					"grid grid-cols-[5fr_6fr] gap-x-[clamp(20px,2.2vw,36px)]",
				)}
			>
				<Total
					label={t("career.finances.income")}
					value={income.value + moved.sale}
					lines={[...budgetLines(income.parts), ...[sales].filter(counted)]}
				/>
				<Total
					label={t("career.finances.spending")}
					value={wages.value + moved.transfer + moved.buyout + moved.release}
					lines={spending
						.map(([key, value], i) => ({
							key,
							value,
							label: t(`career.finances.line.${key}`),
							amount: spent[i],
						}))
						.filter(counted)}
				/>
			</div>
		</Panel>
	);
}

function Total({
	label,
	value,
	lines,
}: {
	label: string;
	value: number;
	lines: readonly MoneyLine[];
}) {
	const { money } = useMoney();
	const id = useId();
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls, not figures.
		<div role="group" aria-labelledby={id} className="grid content-start gap-2">
			<p className="flex items-baseline justify-between gap-3">
				<span id={id} className="font-semibold text-[14px]">
					{label}
				</span>
				<b className="font-semibold text-[15px] tabular-nums">{money(value)}</b>
			</p>
			<MoneyLines lines={lines} className={TIGHT} />
		</div>
	);
}
