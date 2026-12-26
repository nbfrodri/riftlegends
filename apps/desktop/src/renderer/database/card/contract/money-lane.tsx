import { Slider } from "@rift-legends/ui-kit/components/slider";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useMoney } from "../../../money";
import { Ends } from "./fee-lane";
import { MoneyField } from "./money-field";

// One of the two figures of an offer (plan 17, O1; #1886): written or moved
// along a bar that has what is normal, what there is now and how far the
// user's club can go.

/** Beyond what the user's club can pay. */
const HATCH = {
	backgroundImage:
		"repeating-linear-gradient(135deg, var(--color-bad) 0 2px, transparent 2px 7px)",
};

interface Range {
	readonly min: number;
	readonly max: number;
}

export interface MoneyLaneProps {
	readonly label: string;
	/** What is said beside the figure, instead of the label. */
	readonly title: ReactNode;
	readonly value: number;
	readonly format: (dollars: number) => string;
	/** How much an arrow key moves it, in units of the currency shown. */
	readonly step: number;
	/** Where the bar ends, and what the figure is kept within. */
	readonly top: number;
	readonly bounds: Range;
	readonly normal: Range | null;
	/** A figure to compare with, at the end of the line under the bar. */
	readonly mark: { readonly label: string; readonly dollars: number } | null;
	/** What was asked for in its place. */
	readonly asked: number | null;
	/** The most the user's club can pay. */
	readonly limit: number | null;
	/** It pays the clause, so nobody can refuse it. */
	readonly settles?: boolean;
	readonly disabled: boolean;
	readonly onChange: (dollars: number) => void;
}

export function MoneyLane(props: MoneyLaneProps) {
	const { label, title, value, format, bounds, normal, mark, limit } = props;
	const { t } = useTranslation();
	const { short, unit } = useMoney();
	const step = props.step * unit;
	const last = Math.max(1, Math.ceil(props.top / step));
	const isOver = limit !== null && value > limit;
	const take = (dollars: number) =>
		props.onChange(
			Math.min(bounds.max, Math.max(bounds.min, Math.round(dollars))),
		);
	return (
		<div className="grid gap-2">
			<div className="flex items-center justify-between gap-2">
				<span className="flex min-w-0 items-center gap-2 text-[14px] text-muted leading-tight">
					{title}
				</span>
				<MoneyField
					label={label}
					value={value}
					format={format}
					invalid={isOver}
					disabled={props.disabled}
					onChange={take}
				/>
			</div>
			<Slider
				label={label}
				min={0}
				max={last}
				value={value / step}
				onChange={(at) => take(at * step)}
				format={() => format(value)}
				disabled={props.disabled}
				handle={value === props.asked ? "bg-warn" : "bg-text"}
				lane={<Lane {...props} top={last * step} isOver={isOver} />}
			/>
			{limit !== null && limit < props.top && (
				<Limit at={Math.max(0, limit) / (last * step)}>
					{t("contract.form.limit")}{" "}
					<b className="tabular-nums">{format(Math.max(0, limit))}</b>
				</Limit>
			)}
			<Ends
				start={
					normal && {
						label: t("contract.form.normal"),
						figure: t("contract.answer.range", {
							min: short(normal.min),
							max: short(normal.max),
						}),
					}
				}
				end={mark && { label: mark.label, figure: short(mark.dollars) }}
			/>
		</div>
	);
}

function Lane({
	value,
	top,
	normal,
	mark,
	asked,
	limit,
	settles = false,
	isOver,
}: MoneyLaneProps & { isOver: boolean }) {
	const at = (dollars: number) =>
		`${Math.min(100, Math.max(0, (100 * dollars) / top))}%`;
	const paid = isOver ? Math.max(0, limit ?? 0) : value;
	return (
		<span aria-hidden="true">
			{limit !== null && limit < top && (
				<i
					data-slot="beyond"
					className="absolute inset-y-0 right-0"
					style={{ ...HATCH, left: at(limit) }}
				/>
			)}
			<i
				className={cn(
					"absolute inset-y-0 left-0",
					settles ? "bg-good" : "bg-action",
				)}
				style={{ width: at(paid) }}
			/>
			{isOver && (
				<i
					className="absolute inset-y-0 bg-bad"
					style={{ left: at(paid), right: `calc(100% - ${at(value)})` }}
				/>
			)}
			{normal && (
				<i
					className="absolute -inset-y-1 border-2 border-muted"
					style={{
						left: at(normal.min),
						right: `calc(100% - ${at(normal.max)})`,
					}}
				/>
			)}
			{limit !== null && limit < top && (
				<Mark at={at(limit)} tone="bg-bad" />
			)}
			{mark && <Mark at={at(mark.dollars)} tone="bg-text" />}
			{asked !== null && <Mark at={at(asked)} tone="bg-warn" />}
		</span>
	);
}

const Mark = ({ at, tone }: { at: string; tone: string }) => (
	<i
		className={cn("absolute -inset-y-1.5 w-[3px] -translate-x-1/2", tone)}
		style={{ left: at }}
	/>
);

/** Under where the hatching starts, within the ends of the bar. */
const Limit = ({ at, children }: { at: number; children: ReactNode }) => (
	<span className="flex whitespace-nowrap text-[13px] text-bad leading-none">
		<span style={{ flex: `${at} 1 0` }} />
		<span>{children}</span>
		<span style={{ flex: `${1 - at} 1 0` }} />
	</span>
);
