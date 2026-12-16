import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useTranslation } from "react-i18next";
import {
	PolarAngleAxis,
	PolarGrid,
	PolarRadiusAxis,
	Radar,
	RadarChart,
} from "recharts";

// A radar of 1 to 4 series on a 0–100 scale (#858; plan 42, E7): the
// attribute radar and the stat radar draw on it. Each axis label shows each
// series' value in its colour and explains itself in the Caja tooltip. The
// drawing is hidden from screen readers; a list reads each axis instead.

/** The colour of each series, in order: the player first. */
const SERIES = [
	{ stroke: "var(--color-action)", swatch: "bg-action", text: "fill-action" },
	{ stroke: "var(--color-warn)", swatch: "bg-warn", text: "fill-warn" },
	{
		stroke: "var(--color-series-3)",
		swatch: "bg-series-3",
		text: "fill-series-3",
	},
	{
		stroke: "var(--color-series-4)",
		swatch: "bg-series-4",
		text: "fill-series-4",
	},
] as const;

/** Most series a radar draws. */
export const MAX_SERIES = SERIES.length;

export interface RadarAxisData {
	readonly key: string;
	readonly label: string;
	/** The tooltip under the label's name. */
	readonly help: string;
	/** One value per series, `null` where a series has none. */
	readonly values: readonly (number | null)[];
}

export interface RadarSeries {
	readonly name: string;
	/** Read after the name in the legend, such as why it is not drawn. */
	readonly note?: string | undefined;
}

export function SeriesRadar({
	axes,
	series,
	label,
	read,
	size,
}: {
	axes: readonly RadarAxisData[];
	/** The first `MAX_SERIES`; a series without any value is not drawn. */
	series: readonly RadarSeries[];
	/** Names the list the screen reader hears. */
	label: string;
	/** What the screen reader hears for one axis. */
	read: (axis: RadarAxisData) => string;
	/** Width and height in px; without it, the chart fills its box. */
	size?: number | undefined;
}) {
	const { t } = useTranslation();
	const shown = series.slice(0, MAX_SERIES);
	const drawn = shown.map((_, index) =>
		axes.some((axis) => (axis.values[index] ?? null) !== null),
	);
	const data = axes.map((axis) => ({
		key: axis.key,
		...Object.fromEntries(
			shown.map((_, index) => [`s${index}`, axis.values[index] ?? 0]),
		),
	}));
	return (
		<div className="flex h-full min-h-0 flex-col">
			{shown.length > 1 && (
				<ul
					aria-label={t("playerRadar.legend")}
					className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-[clamp(13px,2vh,17px)]"
				>
					{shown.map((entry, index) => (
						<li key={entry.name} className="inline-flex items-center gap-2">
							<span
								aria-hidden="true"
								data-slot="series-swatch"
								className={`size-2.5 shrink-0 ${SERIES[index]?.swatch}`}
							/>
							{entry.name}
							{entry.note && <span className="text-muted"> {entry.note}</span>}
						</li>
					))}
				</ul>
			)}
			<div
				data-slot="radar-chart"
				aria-hidden="true"
				className="min-h-0 flex-1"
			>
				<RadarChart
					{...(size
						? { width: size, height: size }
						: { responsive: true, style: { width: "100%", height: "100%" } })}
					data={data}
					outerRadius="66%"
					accessibilityLayer={false}
				>
					<PolarGrid stroke="var(--color-line)" />
					<PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
					<PolarAngleAxis
						dataKey="key"
						tick={({ x, y, textAnchor, index, payload }) => {
							const axis = axes[index];
							if (!axis) return null;
							// Labels above the centre sit over their point; below it, under.
							const sin = Math.sin(((payload.coordinate ?? 0) * Math.PI) / 180);
							const dy = sin > 0.5 ? "-1.6em" : sin < -0.5 ? "0.9em" : "-0.3em";
							return (
								<Tooltip heading={axis.label} content={axis.help}>
									<text
										data-slot="radar-axis"
										// The gaps between its two lines open the tooltip too.
										pointerEvents="bounding-box"
										x={x}
										y={y}
										textAnchor={textAnchor}
										className="fill-muted text-[clamp(12px,1.8vh,16px)]"
									>
										<tspan x={x} dy={dy}>
											{axis.label}
										</tspan>
										{shown.map((entry, at) => (
											<tspan
												key={entry.name}
												{...(at === 0 ? { x, dy: "1.25em" } : { dx: "0.5em" })}
												className={`${SERIES[at]?.text} font-bold`}
											>
												{axis.values[at] ?? "—"}
											</tspan>
										))}
									</text>
								</Tooltip>
							);
						}}
					/>
					{SERIES.slice(0, shown.length).map(
						({ stroke }, index) =>
							drawn[index] && (
								<Radar
									key={stroke}
									dataKey={`s${index}`}
									stroke={stroke}
									fill={stroke}
									fillOpacity={index === 0 ? 0.3 : 0.2}
									isAnimationActive={false}
								/>
							),
					)}
				</RadarChart>
			</div>
			<ul className="sr-only" aria-label={label}>
				{axes.map((axis) => (
					<li key={axis.key}>{read(axis)}</li>
				))}
			</ul>
		</div>
	);
}
