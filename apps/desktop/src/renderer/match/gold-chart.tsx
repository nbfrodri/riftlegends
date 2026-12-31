import type { MapSnapshot } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type ReactNode, useId, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { StatIcon } from "../assets/stat-icon";
import { clockTime } from "./playback";
import { type TeamNames, useGoldDiff, useGoldFormat } from "./scoreboard";

/** The smallest half-height of the chart, so an early 100 gold lead stays small. */
const MIN_RANGE = 2000;
const STEP = 1000;

/** Gold shown from the zero line to each edge: the biggest lead, rounded up to a thousand. */
export function goldRange(leads: readonly number[]) {
	const peak = Math.max(0, ...leads.map(Math.abs));
	return Math.max(MIN_RANGE, Math.ceil(peak / STEP) * STEP);
}

// Blue's lead goes up, red's goes down; the zero line sits at y = 50.
const WIDTH = 600;
const ZERO = 50;

/** Moments of the game to mark on the curve (#1784). */
export interface ChartMarks {
	seconds: readonly number[];
	/** Where each line starts over the plot, in % of its width. */
	anchors: (at: readonly number[]) => readonly number[];
	/** What names them right over the plot; without it, it is outside. */
	lane?: (at: readonly number[]) => ReactNode;
}

/** A line from what names each moment down to its point of the curve. */
function Marks(props: {
	points: readonly { x: number; y: number }[];
	part: "links" | "dots";
	anchors: readonly number[];
}) {
	if (props.part === "links")
		return (
			<svg
				aria-hidden="true"
				viewBox="0 0 100 10"
				preserveAspectRatio="none"
				className="col-start-1 h-3 w-full overflow-visible"
			>
				{props.points.map(({ x }, i) => (
					<path
						key={x}
						d={`M${props.anchors[i]} 0L${x} 10`}
						stroke="var(--color-muted)"
						vectorEffect="non-scaling-stroke"
						fill="none"
					/>
				))}
			</svg>
		);
	return props.points.map(({ x, y }) => (
		<span key={x} aria-hidden="true">
			<span
				className="absolute top-0 w-px -translate-x-1/2 bg-muted"
				style={{ left: `${x}%`, height: `${y}%` }}
			/>
			<span
				data-mark=""
				className="absolute size-2.5 -translate-1/2 rounded-full bg-text ring-2 ring-panel"
				style={{ left: `${x}%`, top: `${y}%` }}
			/>
		</span>
	));
}

export function GoldChart({
	snapshots,
	index,
	names,
	duration,
	teamLabels = false,
	marks,
	captionLast = false,
	className = "h-full",
}: {
	snapshots: readonly MapSnapshot[];
	index: number;
	names: TeamNames;
	duration: number;
	/** Name each team on its half of the plot, in its side's colour (#1082). */
	teamLabels?: boolean;
	marks?: ChartMarks | undefined;
	/** The caption under the plot, when something names it from above. */
	captionLast?: boolean;
	className?: string;
}) {
	const { t } = useTranslation();
	const goldDiff = useGoldDiff();
	const format = useGoldFormat();
	const id = useId();
	const chart = useMemo(() => {
		const leads = snapshots
			.slice(0, index + 1)
			.map((s) => s.blue.gold - s.red.gold);
		const range = goldRange(leads);
		const lastSecond = Math.min(index * 60, duration);
		const points = leads.map((lead, i) => {
			const x = (WIDTH * Math.min(i * 60, duration)) / Math.max(lastSecond, 1);
			return `${x} ${ZERO - (ZERO * lead) / range}`;
		});
		const line = `M${points.join(" L")}`;
		return {
			line,
			area: `${line} V${ZERO} H0 Z`,
			range,
			lastSecond,
			lead: leads.at(-1) ?? 0,
			at: (second: number) => {
				const i = Math.floor(second / 60);
				const from = leads[i] ?? leads.at(-1) ?? 0;
				const to = leads[i + 1] ?? from;
				const lead = from + (to - from) * (second / 60 - i);
				return {
					x: (100 * Math.min(second, lastSecond)) / Math.max(lastSecond, 1),
					y: ZERO - (ZERO * lead) / range,
				};
			},
		};
	}, [snapshots, index, duration]);
	const leader = chart.lead === 0 ? undefined : chart.lead < 0 ? "red" : "blue";
	const title = leader
		? t("draft.match.lead", { team: names[leader] })
		: t("draft.match.faceToFace.gold");
	const amount =
		chart.lead === 0 ? t("draft.match.even") : goldDiff(Math.abs(chart.lead));
	const halves = [
		{ side: "blue", y: 0 },
		{ side: "red", y: ZERO },
	] as const;
	const points = marks?.seconds.map(chart.at) ?? [];
	const at = points.map(({ x }) => x);
	const anchors = marks?.anchors(at) ?? [];
	return (
		<figure
			className={cn(
				"flex min-w-0 flex-col bg-panel px-3.5 py-[9px] [&_[data-side=blue]]:[--side:var(--color-side-blue)] [&_[data-side=red]]:[--side:var(--color-side-red)]",
				className,
			)}
		>
			<figcaption
				className={`flex items-center justify-between gap-2 font-bold text-[13px] ${captionLast ? "order-1" : ""}`}
			>
				<Tooltip content={title}>
					<span className="flex min-w-0 items-center gap-1.5">
						<StatIcon stat="gold" size={16} />
						<span className="truncate">{title}</span>
					</span>
				</Tooltip>
				<strong
					data-side={leader}
					className="whitespace-nowrap text-(--side) text-[clamp(15px,1.4vw,21px)]"
				>
					{amount}
				</strong>
			</figcaption>
			<div
				className={
					marks
						? "grid min-h-0 flex-1 grid-cols-[92%_8%] grid-rows-[auto_auto_minmax(0,1fr)_auto]"
						: "mt-1 grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_auto] grid-rows-[minmax(0,1fr)_auto] gap-x-2 gap-y-1"
				}
			>
				{marks && (
					<>
						<div className="relative col-start-1">{marks.lane?.(at)}</div>
						<Marks points={points} part="links" anchors={anchors} />
					</>
				)}
				<div className="relative col-start-1 min-h-0">
					<svg
						viewBox={`0 0 ${WIDTH} 100`}
						preserveAspectRatio="none"
						role="img"
						className="absolute inset-0 h-full w-full"
						aria-label={t("draft.match.chart", {
							blue: names.blue,
							red: names.red,
							lead: amount,
						})}
					>
						<defs>
							{halves.map(({ side, y }) => (
								<clipPath key={side} id={`${id}-${side}`}>
									<rect y={y} width={WIDTH} height={ZERO} />
								</clipPath>
							))}
						</defs>
						<path
							d={`M0 25H${WIDTH} M0 75H${WIDTH}`}
							fill="none"
							stroke="var(--color-line)"
							strokeDasharray="3 5"
							vectorEffect="non-scaling-stroke"
						/>
						{halves.map(({ side }) => (
							<g
								key={side}
								clipPath={`url(#${id}-${side})`}
								color={`var(--color-side-${side})`}
							>
								<path d={chart.area} fill="currentColor" opacity=".3" />
								<path
									data-lead-line={side === "blue" ? "" : undefined}
									d={chart.line}
									fill="none"
									stroke="currentColor"
									strokeWidth="2"
									vectorEffect="non-scaling-stroke"
									strokeLinejoin="round"
								/>
							</g>
						))}
						<path
							d={`M0 ${ZERO}H${WIDTH}`}
							stroke="var(--color-muted)"
							strokeWidth="1"
							vectorEffect="non-scaling-stroke"
						/>
					</svg>
					{teamLabels &&
						halves.map(({ side }) => (
							<Tooltip key={side} content={names[side]}>
								<span
									data-team-label=""
									data-side={side}
									className={`absolute left-1 max-w-[60%] truncate font-semibold text-(--side) text-[12px] leading-none ${side === "blue" ? "top-1" : "bottom-1"}`}
								>
									{names[side]}
								</span>
							</Tooltip>
						))}
					<Marks points={points} part="dots" anchors={anchors} />
				</div>
				<div
					aria-hidden="true"
					className="flex flex-col justify-between text-right text-[11px] leading-none"
				>
					<span data-axis data-side="blue" className="text-(--side)">
						{format.format(chart.range)}
					</span>
					<span data-axis className="text-muted">
						0
					</span>
					<span data-axis data-side="red" className="text-(--side)">
						{format.format(chart.range)}
					</span>
				</div>
				<div className="flex items-center justify-between gap-2 text-[11px] text-muted">
					{[0, 1, 2, 3].map((n) => (
						<span key={n}>
							{clockTime(Math.floor((chart.lastSecond * n) / 3))}
						</span>
					))}
				</div>
			</div>
		</figure>
	);
}
