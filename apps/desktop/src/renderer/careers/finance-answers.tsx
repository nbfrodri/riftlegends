import type { CareerFinances } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type ReactNode, useId } from "react";
import { Trans, useTranslation } from "react-i18next";
import { EstimatedText } from "../estimated-mark";
import { useMoney } from "../money";
import { Figure } from "./figure";
import type { FinanceDetails } from "./finance-details";
import { limitParts, spentOf } from "./finance-flow";
import { wageRoom } from "./finances";
import { Key, partStyle, TONES } from "./limit-bar";

// The two answers of Finances: how much can still be spent on signings and
// paid in wages, with what is used, waiting and free of each (plan 30, U1).

interface AnswerProps {
	finances: CareerFinances;
	details: FinanceDetails;
}

export function TransferAnswer({ finances, details }: AnswerProps) {
	const { t } = useTranslation();
	const { short } = useMoney();
	const spent = spentOf(finances);
	const blocked = wageRoom(finances).left < 0;
	return (
		<Answer
			{...{ finances, details }}
			limit="transfers"
			title={t("career.finances.budget")}
			// Over the wage cap it is there, but it cannot be spent.
			sentence={blocked ? "have" : "spend"}
			amount={finances.left.transfers}
		>
			{spent > 0 ? (
				<Key tone="spent" label={t("career.finances.line.spent")}>
					{short(spent)}
				</Key>
			) : (
				<span className="text-muted">{t("career.finances.nothingSpent")}</span>
			)}
			<Waiting value={finances.reserved.transfers} />
		</Answer>
	);
}

export function WageAnswer({ finances, details }: AnswerProps) {
	const { t } = useTranslation();
	const { short } = useMoney();
	const { by, cap, left } = wageRoom(finances);
	const over = left < 0;
	const estimated = by === "league" && finances.leagueCap?.estimated;
	return (
		<Answer
			{...{ finances, details }}
			limit="wages"
			title={t("career.finances.wages")}
			sentence={over ? "over" : "pay"}
			amount={left}
		>
			{over && <span className="text-bad">{t("career.finances.blocked")}</span>}
			<Key tone="spent" label={t("career.finances.paid")}>
				{short(finances.wages.value)}
			</Key>
			<Waiting value={finances.reserved.wages} />
			<span className="ml-auto text-muted">
				{t("career.finances.cap")}{" "}
				<b className="font-semibold text-text">
					{estimated ? <EstimatedText>{short(cap)}</EstimatedText> : short(cap)}
				</b>
			</span>
		</Answer>
	);
}

function Waiting({ value }: { value: number }) {
	const { t } = useTranslation();
	const { short } = useMoney();
	if (value === 0) return null;
	return (
		<Key tone="waiting" label={t("career.finances.waiting")}>
			{short(value)}
		</Key>
	);
}

/** «Puedes gastar 4,23 M$ en fichajes» over its bar. */
function Answer({
	finances,
	details,
	limit,
	title,
	sentence,
	amount,
	children,
}: AnswerProps & {
	limit: "transfers" | "wages";
	title: string;
	sentence: "spend" | "have" | "pay" | "over";
	amount: number;
	/** The line under the bar. */
	children: ReactNode;
}) {
	const { t } = useTranslation();
	const { short } = useMoney();
	const id = useId();
	const color =
		amount < 0 ? "text-bad" : amount > 0 ? "text-good" : "text-text";
	return (
		<section
			aria-labelledby={id}
			className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-[clamp(8px,1.4vh,16px)] bg-panel p-[clamp(12px,1.9vh,22px)]"
		>
			<h2 id={id} className="sr-only">
				{title}
			</h2>
			<div className="flex flex-wrap items-baseline gap-x-2.5 text-[clamp(15px,1.25vw,21px)] leading-none">
				<Trans
					t={t}
					i18nKey={`career.finances.answer.${sentence}`}
					values={{ amount: short(Math.abs(amount)) }}
					components={{
						b: (
							<Figure
								detail={details.limit(limit)}
								className={cn(
									"font-bold font-display text-[clamp(30px,2.75vw,50px)] tabular-nums tracking-[-0.03em]",
									color,
								)}
							/>
						),
					}}
				/>
			</div>
			<ul className="flex h-[clamp(22px,3.4vh,38px)] gap-[2px]">
				{limitParts({ finances, limit }).map((part) => {
					const detail = details.part(limit, part);
					return (
						<li
							key={part.key}
							className="min-w-0"
							style={partStyle(part.drawn)}
						>
							<Figure
								detail={detail}
								// A label that does not fit whole wraps out of sight, after the
								// first item: its tooltip and its name still say it.
								className={cn(
									"flex h-full flex-wrap overflow-hidden text-[clamp(13px,0.95vw,16px)] text-on-action leading-none",
									TONES[part.tone],
								)}
							>
								<span className="h-full w-px" />
								<span className="flex h-full items-center whitespace-nowrap px-2 font-semibold">
									{detail.label}
								</span>
							</Figure>
						</li>
					);
				})}
			</ul>
			<div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[clamp(13px,1vw,17px)] leading-none">
				{children}
			</div>
		</section>
	);
}
