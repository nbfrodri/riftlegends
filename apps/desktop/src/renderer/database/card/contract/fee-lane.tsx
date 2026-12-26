import { Slider } from "@rift-legends/ui-kit/components/slider";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useEffect, useRef, useSyncExternalStore } from "react";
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
				start={{
					label: t("contract.answer.normal"),
					figure: t("contract.answer.range", {
						min: short(price.min),
						max: short(price.max),
					}),
				}}
				end={{ label: t("contract.clause"), figure: short(clause) }}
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
	const slider = useRef<HTMLDivElement>(null);
	useEffect(() => {
		slider.current?.querySelector("input")?.focus({ preventScroll: true });
	}, []);
	return (
		<div className="grid gap-3">
			<div className="flex items-end justify-between gap-3">
				<Label>{t("contract.answer.youAsk")}</Label>
				<Rounds now={round} />
			</div>
			<Big size={28}>{short(amountOf(value))}</Big>
			<div ref={slider}>
				<Slider
					label={t("contract.answer.youAsk")}
					// With only the clause left to ask for, it stays at its end.
					min={last > first ? first : first - 1}
					max={last}
					value={value}
					onChange={(next) => onChange(Math.max(first, next))}
					format={(next) => short(amountOf(next))}
					className="h-6"
				/>
			</div>
			<Ends
				start={{ label: t("contract.answer.theyOfferFee"), figure: short(fee) }}
				end={{ label: t("contract.clause"), figure: short(clause) }}
			/>
		</div>
	);
}

interface End {
	readonly label: string;
	readonly figure: string;
}

/** Under a bar: what is at its start and at its end. */
export const Ends = ({
	start,
	end,
}: {
	start: End | null;
	end: End | null;
}) => (
	<div className="flex justify-between gap-2 whitespace-nowrap text-[13px] text-muted leading-none">
		{[start, end].map((one, index) => (
			<span key={index === 0 ? "start" : "end"}>
				{one && (
					<>
						{one.label} <b className="text-text tabular-nums">{one.figure}</b>
					</>
				)}
			</span>
		))}
	</div>
);
