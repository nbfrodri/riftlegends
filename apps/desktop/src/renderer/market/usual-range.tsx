import type { MoneyRange } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { CSSProperties, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Figure } from "../careers/figure";
import { useMoney } from "../money";
import { useMoneyRange } from "./value-text";

// What a player like him usually costs or earns, on a bar of money (#1890):
// a solid stretch with its figure next to it, a line for his clause, and a
// tooltip that says what they are.

/** Where `dollars` falls on a bar that ends at `top`, from 0 to 1. */
export const placeOn = (top: number) => (dollars: number) =>
	Math.min(1, Math.max(0, dollars / Math.max(1, top)));

export const percent = (place: number) => `${100 * place}%`;

interface UsualProps {
	/** Of what the range is: the value of a player, his price or his salary. */
	readonly of: "value" | "price" | "salary";
	readonly range: MoneyRange;
	/** Exact, unless its text says otherwise. */
	readonly clause?: number | null;
	readonly className?: string;
	readonly children: ReactNode;
}

/** The drawing of a range, whose tooltip and name say what it is. */
export function Usual({
	of,
	range,
	clause = null,
	className,
	children,
}: UsualProps) {
	const { t } = useTranslation();
	const { short } = useMoney();
	const { short: shortRange, spoken } = useMoneyRange();
	return (
		<Figure
			detail={{
				label: t(`market.usual.${of}`),
				value: shortRange(range),
				said: spoken(range),
				lines:
					clause === null
						? []
						: [
								{
									key: "clause",
									label: t("contract.clause"),
									amount: short(clause),
								},
							],
				note: t(`market.usual.${of}Note`),
			}}
			className={className}
		>
			{children}
		</Figure>
	);
}

/** The stretch of a bar between two places. */
export const Stretch = ({
	from,
	to,
	className,
}: {
	from: number;
	to: number;
	className?: string;
}) => (
	<i
		className={cn("absolute inset-y-0 min-w-[3px] bg-text", className)}
		style={{ left: percent(from), width: percent(to - from) }}
	/>
);

/** The line of a clause, inside the ends of its bar. */
export const ClauseLine = ({ at }: { at: number }) => (
	<i
		className="absolute -inset-y-1 w-[3px] bg-warn"
		style={{ left: percent(at), translate: percent(-at) }}
	/>
);

const share = (part: number): CSSProperties => ({ flex: `${part} 1 0` });

/**
 * A text over or under its place on a bar, never past the ends: whatever it
 * measures, the point of it that is `at` of its width is on the place.
 */
export const AtPlace = ({
	at,
	className,
	children,
}: {
	at: number;
	className?: string;
	children: ReactNode;
}) => (
	<span className={cn("flex whitespace-nowrap leading-none", className)}>
		<span style={share(at)} />
		<span>{children}</span>
		<span style={share(1 - at)} />
	</span>
);

/** Under a bar that ends at `top`: the stretch of what is usual and its figure. */
export function UsualUnder({
	of,
	range,
	top,
	label,
	clause,
}: Pick<UsualProps, "of" | "range" | "clause"> & {
	top: number;
	label: string;
}) {
	const { short } = useMoneyRange();
	const place = placeOn(top);
	const [from, to] = [place(range.min), place(range.max)];
	return (
		<Usual
			{...{ of, range }}
			{...(clause !== undefined && { clause })}
			className="grid gap-1.5"
		>
			<span className="relative h-1.5">
				<Stretch from={from} to={to} />
			</span>
			<AtPlace at={(from + to) / 2} className="text-[13px] text-muted">
				{label} <b className="text-text tabular-nums">{short(range)}</b>
			</AtPlace>
		</Usual>
	);
}

/** The width of a figure beside its bar: the same one keeps rows to scale. */
const BESIDE = "w-[5.7em] shrink-0";

/**
 * In one line of a table: the range and his clause on the scale of the whole
 * table, each figure beside its end of the drawing.
 */
export function UsualRow({
	range,
	clause,
	clauseText,
	top,
}: {
	range: MoneyRange;
	clause: number | null;
	/** The clause as it reads, with its mark when it is estimated. */
	clauseText: ReactNode;
	top: number;
}) {
	const { short } = useMoneyRange();
	const place = placeOn(top);
	const [min, max] = [place(range.min), place(range.max)];
	const line = clause === null ? null : place(clause);
	const from = Math.min(min, line ?? min);
	const to = Math.max(max, line ?? max);
	const width = to - from || 1;
	const within = (at: number) => (at - from) / width;
	const figures = [short(range), clauseText];
	// A clause below what he is worth goes on its side.
	if (line !== null && line < min) figures.reverse();
	const rail = <span className="h-px bg-line" />;
	return (
		<Usual
			of="value"
			{...{ range, clause }}
			className="flex items-center gap-1.5 font-semibold text-[14px] tabular-nums leading-none"
		>
			<span className="grid" style={share(from)}>
				{rail}
			</span>
			<span className={cn(BESIDE, "text-right")}>{figures[0]}</span>
			<span className="relative h-3 min-w-[3px]" style={share(width)}>
				<Stretch from={within(min)} to={within(max)} />
				{line !== null && <ClauseLine at={within(line)} />}
			</span>
			<span className={cn(BESIDE, "text-left")}>{figures[1]}</span>
			<span className="grid" style={share(1 - to)}>
				{rail}
			</span>
		</Usual>
	);
}
