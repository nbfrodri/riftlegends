import { Button } from "@rift-legends/ui-kit/components/button";
import { Slider } from "@rift-legends/ui-kit/components/slider";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { exactMoney, useMoney } from "../../../money";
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
	/** Where the bar ends unless more is written, and what the figure is kept within. */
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
	const { label, title, value, format, bounds, normal, mark, limit, asked } =
		props;
	const { t } = useTranslation();
	const { money, short, parse, unit } = useMoney();
	const step = props.step * unit;
	/** Only writing past it moves its end: the handle never does. */
	const [written, setWritten] = useState(value);
	const top = Math.max(props.top, written);
	const last = Math.max(1, Math.ceil(top / step));
	const lane = useRef<HTMLDivElement>(null);
	const isOver = limit !== null && value > limit;
	const told = [asked, mark?.dollars ?? null, limit && Math.max(0, limit)];
	const take = (dollars: number, read = format) => {
		const exact = exactMoney(
			Math.round(dollars),
			told,
			(one) => parse(read(one))?.dollars,
		);
		const taken = Math.min(bounds.max, Math.max(bounds.min, exact));
		props.onChange(taken);
		return taken;
	};
	return (
		<div ref={lane} className="grid gap-2">
			<div className="flex items-center justify-between gap-2">
				<span className="flex min-w-0 items-center gap-2 text-[14px] text-muted leading-tight">
					{asked === null || asked === value ? (
						title
					) : (
						<Back
							off={props.disabled}
							onClick={() => {
								setWritten(take(asked));
								// It goes with what it puts back.
								lane.current
									?.querySelector<HTMLInputElement>("input:not([inputmode])")
									?.focus({ preventScroll: true });
							}}
						>
							{t("contract.form.asks", { amount: format(asked) })}
						</Back>
					)}
				</span>
				<MoneyField
					label={label}
					value={value}
					format={format}
					invalid={isOver}
					disabled={props.disabled}
					onChange={({ dollars, isMillions }) =>
						// Whole, it is the one written, however alike they read in short.
						setWritten(take(dollars, isMillions ? format : money))
					}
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
			{limit !== null && limit < top && (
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

/** What was asked for, to have it again once the figure is another. */
const Back = ({
	off,
	onClick,
	children,
}: {
	off: boolean;
	onClick: () => void;
	children: ReactNode;
}) => (
	<Button
		type="button"
		variant="secondary"
		disabled={off}
		onClick={onClick}
		className="whitespace-nowrap px-2 py-1 text-[13px] text-warn tabular-nums"
	>
		{children}
	</Button>
);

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
			{limit !== null && limit < top && <Mark at={at(limit)} tone="bg-bad" />}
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
