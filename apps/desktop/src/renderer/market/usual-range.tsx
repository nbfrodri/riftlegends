import type { MoneyRange } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { CSSProperties, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Figure } from "../careers/figure";
import { EstimatedText } from "../estimated-mark";
import type { MarketTerms } from "../market-rows";
import { useMoney } from "../money";
import { useMoneyRange } from "./value-text";

// What a player like him usually costs or earns, on a bar of money (#1890):
// a solid stretch with its figure next to it, a line for his clause, and a
// tooltip that says what they are.

/** Where `dollars` falls on a bar that ends at `top`, from 0 to 1. */
export const placeOn = (top: number) => (dollars: number) =>
	Math.min(1, Math.max(0, dollars / Math.max(1, top)));

export const percent = (place: number) => `${100 * place}%`;

/** A figure to compare a range with, as his clause. */
export interface ComparedMoney {
	readonly label: string;
	readonly dollars: number;
	/** Nobody published it. */
	readonly isGuess: boolean;
}

interface UsualProps {
	/** Of what the range is: the value of a player, his price or his salary. */
	readonly of: "value" | "price" | "salary";
	readonly range: MoneyRange;
	readonly mark: ComparedMoney | null;
	readonly className?: string;
	readonly children: ReactNode;
}

/** The clause of a contract, to compare with a range. */
export function useClause(
	contract: MarketTerms["contract"],
): ComparedMoney | null {
	const { t } = useTranslation();
	if (!contract || contract.buyout === null) return null;
	return {
		label: t("contract.clause"),
		dollars: contract.buyout,
		isGuess: contract.estimated.includes("buyout"),
	};
}

/** The drawing of a range, whose tooltip and name say what it is. */
export function Usual({ of, range, mark, className, children }: UsualProps) {
	const { t } = useTranslation();
	const { short: shortRange, spoken } = useMoneyRange();
	const { short } = useMoney();
	return (
		<Figure
			detail={{
				label: t(`market.usual.${of}`),
				value: shortRange(range),
				said: spoken(range),
				lines: mark
					? [
							{
								key: "mark",
								label: mark.label,
								amount: mark.isGuess
									? `${short(mark.dollars)} (${t("staff.estimatedText")})`
									: short(mark.dollars),
							},
						]
					: [],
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

/** The figure itself, with its mark if it is estimated. */
function Compared({ dollars, isGuess }: ComparedMoney) {
	const { short } = useMoney();
	return isGuess ? (
		<EstimatedText hanging>{short(dollars)}</EstimatedText>
	) : (
		short(dollars)
	);
}

interface Under {
	/** Where what it tells starts and ends on the bar. */
	readonly from: number;
	readonly to: number;
	readonly text: ReactNode;
}

/** Two texts in one line under a bar, near their places without a clash. */
const Beside = ({ first, second }: { first: Under; second: Under }) => (
	<span className="flex gap-2 whitespace-nowrap leading-none">
		<span className="-mr-2" style={{ flex: `0 1 ${percent(first.from)}` }} />
		<span>{first.text}</span>
		<span className="ml-auto">{second.text}</span>
		<span className="-ml-2" style={{ flex: `0 1 ${percent(1 - second.to)}` }} />
	</span>
);

/**
 * Under a bar that ends at `top`: the stretch of what is usual with its
 * figure and, in the same line, the one to compare it with.
 */
export function UsualUnder({
	of,
	range,
	top,
	label,
	mark,
}: Pick<UsualProps, "of" | "range" | "mark"> & {
	top: number;
	label: string;
}) {
	const { short: shortRange } = useMoneyRange();
	const place = placeOn(top);
	const [from, to] = [place(range.min), place(range.max)];
	const middle = (from + to) / 2;
	const told = (name: string, figure: ReactNode) => (
		<>
			{name} <b className="text-text tabular-nums">{figure}</b>
		</>
	);
	const usual = { from, to, text: told(label, shortRange(range)) };
	const at = mark && place(mark.dollars);
	const other = mark &&
		at !== null && {
			from: at,
			to: at,
			text: told(mark.label, <Compared {...mark} />),
		};
	return (
		<Usual
			{...{ of, range }}
			mark={mark}
			className="grid gap-1.5 text-[13px] text-muted"
		>
			<span className="relative h-1.5">
				<Stretch from={from} to={to} />
			</span>
			{!other && <AtPlace at={middle}>{usual.text}</AtPlace>}
			{other &&
				(other.from < middle ? (
					<Beside first={other} second={usual} />
				) : (
					<Beside first={usual} second={other} />
				))}
		</Usual>
	);
}

/** Room beside the bar for the longest range and clause: it keeps rows to scale. */
const ROOM = { range: "w-[7.8em]", clause: "w-[4.8em]" };

/**
 * In one line of a table: the range and his clause on the scale of the whole
 * table, each figure beside its end of the drawing.
 */
export function UsualRow({
	range,
	clause,
	top,
}: {
	range: MoneyRange;
	clause: ComparedMoney | null;
	top: number;
}) {
	const { short: shortRange } = useMoneyRange();
	const place = placeOn(top);
	const [min, max] = [place(range.min), place(range.max)];
	const line = clause === null ? null : place(clause.dollars);
	const from = Math.min(min, line ?? min);
	const to = Math.max(max, line ?? max);
	const width = to - from;
	const within = (at: number) => (at - from) / (width || 1);
	const figures = [
		{ room: ROOM.range, text: shortRange(range) },
		{ room: ROOM.clause, text: clause && <Compared {...clause} /> },
	];
	// A clause below what he is worth goes on its side.
	if (line !== null && line < min) figures.reverse();
	const [before, after] = figures;
	return (
		<Usual
			of="value"
			range={range}
			mark={clause}
			className="flex items-center gap-1.5 font-semibold text-[14px] tabular-nums leading-none"
		>
			<span style={share(from)} />
			<span className={cn(before?.room, "shrink-0 text-right")}>
				{before?.text}
			</span>
			<span className="relative h-3 min-w-[3px]" style={share(width)}>
				<Stretch from={within(min)} to={within(max)} />
				{line !== null && <ClauseLine at={within(line)} />}
			</span>
			<span className={cn(after?.room, "shrink-0 text-left")}>
				{after?.text}
			</span>
			<span style={share(1 - to)} />
		</Usual>
	);
}
