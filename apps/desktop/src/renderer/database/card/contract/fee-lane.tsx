import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import type { MarketTerms } from "../../../market-rows";
import { DOLLARS_PER_UNIT, useMoney } from "../../../money";
import { currency } from "../../../settings/currency";
import { Rounds } from "./acts";
import { Big, Label } from "./figures";

// The fee of an offer against what is normal for him and his clause, and the
// figure to ask for instead (plan 17, N3; #1620).

export function FeeLane({
	fee,
	price,
	clause,
}: {
	fee: number;
	price: MarketTerms["price"];
	clause: number;
}) {
	const { t } = useTranslation();
	const { short } = useMoney();
	if (!price) return null;
	// Nothing is above the clause, but it can be below what is normal.
	const top = Math.max(clause, price.max, fee, 1);
	const at = (dollars: number) => `${(100 * dollars) / top}%`;
	return (
		<div className="grid gap-2.5">
			<div aria-hidden="true" className="relative h-4 bg-surface">
				<i
					className={cn(
						"absolute inset-y-0 left-0",
						fee > price.max ? "bg-good" : "bg-action",
					)}
					style={{ width: at(fee) }}
				/>
				<i
					className="absolute -inset-y-1 border-2 border-text"
					style={{ left: at(price.min), width: at(price.max - price.min) }}
				/>
				<i
					className="absolute -inset-y-1 w-[3px] -translate-x-full bg-text"
					style={{ left: at(clause) }}
				/>
			</div>
			<Ends
				label={t("contract.answer.normal")}
				figure={t("contract.answer.range", {
					min: short(price.min),
					max: short(price.max),
				})}
				clause={clause}
			/>
		</div>
	);
}

/** What two decimals of a million tell apart, in the currency shown. */
const STEP = 10_000;

/** What can be asked for: every figure on screen above `fee`, and the clause. */
export function useAsks(fee: number, clause: number) {
	const shown = useSyncExternalStore(currency.subscribe, currency.get);
	const step = STEP * DOLLARS_PER_UNIT[shown];
	const first = Math.floor(fee / step) + 1;
	const last = Math.max(first, Math.ceil(clause / step));
	return {
		first,
		last,
		amountOf: (at: number) => Math.min(clause, Math.round(at * step)),
	};
}

export function AskMore({
	fee,
	clause,
	round,
	asks: { first, last, amountOf },
	value,
	onChange,
}: {
	fee: number;
	clause: number;
	/** The one this would be. */
	round: number;
	asks: ReturnType<typeof useAsks>;
	value: number;
	onChange: (value: number) => void;
}) {
	const { t } = useTranslation();
	const { short } = useMoney();
	const id = useId();
	const input = useRef<HTMLInputElement>(null);
	useEffect(() => input.current?.focus({ preventScroll: true }), []);
	const at = `${last > first ? (100 * (value - first)) / (last - first) : 100}%`;
	return (
		<div className="grid gap-3">
			<div className="flex items-end justify-between gap-3">
				<label htmlFor={id} className="grid gap-1.5">
					<Label>{t("contract.answer.youAsk")}</Label>
				</label>
				<Rounds now={round} />
			</div>
			<Big size={28}>{short(amountOf(value))}</Big>
			<div className="relative h-8">
				<input
					ref={input}
					id={id}
					type="range"
					min={first}
					max={last}
					value={value}
					onChange={(event) => onChange(event.target.valueAsNumber)}
					aria-valuetext={short(amountOf(value))}
					className="peer absolute inset-0 z-10 w-full cursor-pointer opacity-0"
				/>
				<span
					aria-hidden="true"
					className="absolute inset-x-0 top-3 h-2 bg-line outline-offset-8 peer-focus-visible:outline-2 peer-focus-visible:outline-action"
				>
					<i className="block h-full bg-action" style={{ width: at }} />
					<i
						className="absolute -top-2 h-6 w-4 -translate-x-1/2 border-2 border-action bg-text"
						style={{ left: at }}
					/>
				</span>
			</div>
			<Ends
				label={t("contract.answer.theyOfferFee")}
				figure={short(fee)}
				clause={clause}
			/>
		</div>
	);
}

/** Under a bar: what is at its left, and the clause at its end. */
function Ends({
	label,
	figure,
	clause,
}: {
	label: string;
	figure: string;
	clause: number;
}) {
	const { t } = useTranslation();
	const { short } = useMoney();
	return (
		<div className="flex justify-between gap-2 whitespace-nowrap text-[13px] text-muted leading-none">
			<span>
				{label} <b className="text-text tabular-nums">{figure}</b>
			</span>
			<span>
				{t("contract.clause")}{" "}
				<b className="text-text tabular-nums">{short(clause)}</b>
			</span>
		</div>
	);
}
