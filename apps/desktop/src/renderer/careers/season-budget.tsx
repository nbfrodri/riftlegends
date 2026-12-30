import type { BudgetRequest, CareerFinances } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { Button } from "@rift-legends/ui-kit/components/button";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { CoreErrorMessage } from "../core";
import { withSign } from "../fans/club-fans";
import { useMoney } from "../money";
import { movedNow, useDecisionName } from "./decision/decision-money";
import { useFinances } from "./finances";
import { Meter } from "./meter";
import { type MoneyLine, MoneyLines } from "./money-lines";
import type { useSeasonCommand } from "./season-command";

// The board's two limits of the season in its meeting, what each is made of,
// and «Pedir más» with its answer (plan 30, U2).

type Command = ReturnType<typeof useSeasonCommand>;

export function SeasonBudget({
	session,
	command,
	teamName,
}: {
	session: number;
	/** The meeting's, which cannot close while it is sending. */
	command: Command;
	teamName: (id: string) => string;
}) {
	const { t } = useTranslation();
	const title = useId();
	const finances = useFinances(session);
	const { data } = finances;
	if (finances.error) return <CoreErrorMessage error={finances.error} />;
	if (!data) return null;
	return (
		<section
			aria-labelledby={title}
			className="grid content-start gap-[clamp(10px,1.6vh,16px)]"
		>
			<h3
				id={title}
				className="font-bold font-display text-[clamp(18px,2.6vh,23px)] leading-tight tracking-[-0.03em]"
			>
				{t("career.budget.title")}
			</h3>
			<div className="grid grid-cols-2 gap-2">
				<Amount
					label={t("career.budget.transfers")}
					{...data.transferBudget}
					decisions={movedNow(data, "transfers")}
					main
				/>
				<Amount
					label={t("career.budget.wages")}
					{...data.wageCap}
					decisions={movedNow(data, "wageCap")}
					main
				/>
			</div>
			<Amount label={t("career.budget.income")} {...data.income} />
			<AskMore finances={data} command={command} teamName={teamName} />
		</section>
	);
}

type Part = keyof (CareerFinances["transferBudget"]["parts"] &
	CareerFinances["wageCap"]["parts"] &
	CareerFinances["income"]["parts"]);

/** Green what was won or asked for, red a cut, the rest plain. */
const tone = (part: Part, amount: number) => {
	if (amount < 0) return "bad";
	return part === "granted" || part === "carryover" ? "good" : undefined;
};

/** A line for each part that counted in a figure of the board. */
export function useBudgetLines() {
	const { t } = useTranslation();
	const { moneyParts } = useMoney();
	const nameOf = useDecisionName();
	return (
		parts: Partial<Record<Part, number>>,
		{
			only,
			decisions = [],
		}: {
			/** The lines of those parts, which add up on their own. */
			readonly only?: readonly Part[];
			/** What the user's decisions add to them, a line each. */
			readonly decisions?: ReturnType<typeof movedNow>;
		} = {},
	): MoneyLine[] => {
		// The carry-over stops at the year's budget: from there on it is not half.
		const capped =
			parts.carryover === (parts.base ?? 0) + (parts.objectives ?? 0);
		const counted = (Object.entries(parts) as [Part, number][]).filter(
			([part, amount]) => amount !== 0 && (only?.includes(part) ?? true),
		);
		// The board's answer says the granted part too, in its sentence and button.
		const amounts = moneyParts<string>(
			[
				...counted,
				...decisions.map(({ dilemma, amount }) => [dilemma, amount] as const),
			],
			"granted",
		);
		const board: MoneyLine[] = counted.map(([part, amount], i) => ({
			key: part,
			label: t(
				part === "carryover" && capped
					? "career.budget.part.carryoverCapped"
					: `career.budget.part.${part}`,
			),
			amount: amounts[i] ?? "",
			tone: tone(part, amount),
		}));
		return [
			...board,
			...decisions.map(({ situation, amount }, i) => ({
				key: `decision-${i}`,
				label: nameOf(situation),
				amount: withSign(amount, amounts[counted.length + i] ?? ""),
				tone: amount < 0 ? ("bad" as const) : ("good" as const),
			})),
		];
	};
}

/** A figure of the board with a line for each part that counted. */
function Amount({
	label,
	value,
	parts,
	decisions,
	main = false,
}: {
	label: string;
	value: number;
	parts: Partial<Record<Part, number>>;
	decisions?: ReturnType<typeof movedNow>;
	main?: boolean;
}) {
	const { money } = useMoney();
	const lines = useBudgetLines()(parts, { ...(decisions && { decisions }) });
	const id = useId();
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls, not figures.
		<div
			role="group"
			aria-labelledby={id}
			className="grid content-start gap-2 bg-surface px-4 py-[clamp(8px,1.4vh,12px)]"
		>
			<p
				className={cn(
					"flex",
					main ? "flex-col gap-1" : "items-baseline justify-between gap-3",
				)}
			>
				<span id={id} className="font-semibold text-[13px] text-muted">
					{label}
				</span>
				<b
					className={cn(
						"font-bold font-display leading-none tracking-[-0.03em] tabular-nums",
						main ? "text-[clamp(20px,3.2vh,28px)] text-good" : "text-[17px]",
					)}
				>
					{money(value)}
				</b>
			</p>
			<MoneyLines lines={lines} className={main ? undefined : "grid-cols-2"} />
		</div>
	);
}

/** «Pedir más» and, once asked, the board's answer in its place. */
function AskMore({
	finances: { team, request, canAsk },
	command: { send, sending, error },
	teamName,
}: {
	finances: CareerFinances;
	command: Command;
	teamName: (id: string) => string;
}) {
	const { t } = useTranslation();
	const { money } = useMoney();
	const answer = useRef<HTMLParagraphElement>(null);
	// The button that had the focus goes off with the answer, which takes it.
	const asked = useRef(false);
	const own = request?.team === team ? request : null;
	useEffect(() => {
		if (own && asked.current) answer.current?.focus();
	}, [own]);

	if (request && !own)
		return (
			<p className="text-[14px]">
				{t("career.budget.askedAt", { team: teamName(request.team) })}
			</p>
		);
	if (!own && canAsk === null) return null;
	return (
		<div className="grid gap-[clamp(8px,1.4vh,12px)]">
			<div className="flex items-center justify-between gap-4">
				<div className="min-w-0 text-[14px] leading-snug">
					<div role="status">
						{own && (
							<p ref={answer} tabIndex={-1} className="outline-none">
								{answerText(t, money, own)}
							</p>
						)}
					</div>
					{!own && canAsk !== null && (
						<p>{t("career.budget.offer", { amount: money(canAsk) })}</p>
					)}
				</div>
				<Button
					variant="secondary"
					disabled={!!own || sending}
					// Natively disabled while sending, a failure would leave no focus.
					focusableWhenDisabled={sending}
					onClick={() => {
						asked.current = true;
						void send({ kind: "finance.askMore", payload: {} });
					}}
				>
					{own
						? own.granted
							? t("career.budget.granted", { amount: money(own.granted) })
							: t("career.budget.denied")
						: t("career.budget.ask")}
				</Button>
			</div>
			{own && <Reasons request={own} />}
			{error && <CoreErrorMessage error={error} />}
		</div>
	);
}

function answerText(
	t: Translate,
	money: (amount: number) => string,
	{ asked, granted, reason }: BudgetRequest,
) {
	const amounts = { asked: money(asked), granted: money(granted) };
	if (reason === "trusted") return t("career.budget.answer.all", amounts);
	return t(
		`career.budget.answer.${granted ? "half" : "none"}.${reason}`,
		amounts,
	);
}

/** What the board looked at: the two halves of its answer. */
function Reasons({ request }: { request: BudgetRequest }) {
	const { t, i18n } = useTranslation();
	const number = new Intl.NumberFormat(i18n.language, { useGrouping: true });
	return (
		<dl className="grid grid-cols-2 gap-x-6 text-[13px]">
			{(["reputation", "trust"] as const).map((factor) => {
				const label = t(`career.${factor}.title`);
				const text = t("career.reputation.outOf", {
					value: number.format(request[factor]),
					max: number.format(10_000),
				});
				return (
					<div key={factor} className="grid gap-1.5">
						<div className="flex justify-between gap-3">
							<dt className="text-muted">{label}</dt>
							<dd className="shrink-0 tabular-nums">{text}</dd>
						</div>
						<dd className="flex">
							<Meter label={label} value={request[factor]} text={text} />
						</dd>
					</div>
				);
			})}
		</dl>
	);
}
