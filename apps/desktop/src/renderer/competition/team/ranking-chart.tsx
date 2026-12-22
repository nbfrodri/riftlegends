import type { CareerTeamRanking } from "@rift-legends/contracts";
import { tooltipSurface } from "@rift-legends/ui-kit/components/tooltip";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
	CartesianGrid,
	Line,
	LineChart,
	type LineDrawShapeProps,
	ReferenceLine,
	Tooltip,
	type TooltipContentProps,
	XAxis,
	YAxis,
} from "recharts";
import { rankingMonth, rankingWeek } from "../calendar/calendar-dates";
import {
	placeAxis,
	rankingTimeline,
	type TimelineRow,
} from "./ranking-timeline";

// The club's world place week by week (plan 51, U4): 1 at the top, one
// stroke per season. The arrow keys walk the weeks; a table reads them without the
// chart. Nothing is animated, so reduced motion changes nothing.

const axisText = { fill: "var(--color-muted)", fontSize: 13 };
const LINE = "var(--color-action)";

export interface ChartSize {
	readonly width: number;
	readonly height: number;
}

type Timeline = ReturnType<typeof rankingTimeline>;

/** The slots named under the chart: each season, or the months of the only one. */
function slotLabels({ rows, seasons }: Timeline, language: string) {
	if (seasons.length > 1)
		return new Map(
			seasons.map(({ year, first, last }) => [
				Math.floor((first + last) / 2),
				String(year),
			]),
		);
	const labels = new Map<number, string>();
	let previous = "";
	for (const { slot, year, week } of rows) {
		const month = rankingMonth(year, week, language);
		if (month !== previous) labels.set(slot, month);
		previous = month;
	}
	return labels;
}

export function RankingChart({
	weeks,
	size,
}: {
	weeks: CareerTeamRanking["weeks"];
	/** Without it, the chart fills its box. */
	size?: ChartSize | undefined;
}) {
	const { t, i18n } = useTranslation();
	const { timeline, labels, places } = useMemo(() => {
		const timeline = rankingTimeline(weeks);
		return {
			timeline,
			labels: slotLabels(timeline, i18n.language),
			places: placeAxis(Math.max(...timeline.rows.map(({ place }) => place))),
		};
	}, [weeks, i18n.language]);
	const { rows, seasons } = timeline;
	// A line needs two weeks to be seen; the latest one is always marked.
	const marked = new Set([
		rows.length - 1,
		...seasons.filter(({ first, last }) => first === last).map((s) => s.first),
	]);
	const starts = new Set(seasons.map(({ first }) => first));
	return (
		<>
			<LineChart
				{...(size ?? {
					responsive: true,
					style: { width: "100%", height: "100%" },
				})}
				data={rows}
				margin={{ top: 10, right: 16, bottom: 0, left: 0 }}
				aria-label={t("ranking.weeks")}
				aria-description={t("ranking.chartKeys")}
			>
				<CartesianGrid vertical={false} stroke="var(--color-line)" />
				<XAxis
					dataKey="slot"
					scale="band"
					ticks={[...labels.keys()]}
					tickFormatter={(slot: number) => labels.get(slot) ?? ""}
					tick={axisText}
					tickLine={false}
					axisLine={false}
				/>
				<YAxis
					reversed
					domain={[1, places.at(-1) ?? 1]}
					ticks={places}
					interval={0}
					width={40}
					tick={axisText}
					tickLine={false}
					axisLine={false}
				/>
				{seasons.slice(1).map(({ year, first }) => (
					<ReferenceLine
						key={year}
						x={first}
						position="start"
						stroke="var(--color-muted)"
						strokeOpacity={0.6}
					/>
				))}
				<Tooltip
					content={WeekReadout}
					isAnimationActive={false}
					cursor={{ stroke: "var(--color-text)" }}
				/>
				<Line
					dataKey="place"
					stroke={LINE}
					strokeWidth={2}
					isAnimationActive={false}
					shape={(line) => <SeasonStrokes {...line} starts={starts} />}
					dot={({ cx, cy, index }) =>
						marked.has(index) ? (
							<circle
								key={index}
								data-slot="week-dot"
								cx={cx}
								cy={cy}
								r={4}
								fill={LINE}
							/>
						) : null
					}
					activeDot={{ r: 5, fill: LINE, stroke: "var(--color-panel)" }}
				/>
			</LineChart>
			<WeekTable rows={rows} />
		</>
	);
}

/**
 * The line, lifted at the first week of each season. The break is in the
 * stroke, not in the data, so neither the cursor nor the keys stop on it.
 */
function SeasonStrokes({
	points = [],
	starts,
	stroke,
	strokeWidth,
	className,
}: LineDrawShapeProps & { starts: ReadonlySet<number> }) {
	const d = points
		.map(({ x, y }, slot) => `${starts.has(slot) ? "M" : "L"}${x},${y}`)
		.join("");
	return (
		<path
			d={d}
			className={className}
			fill="none"
			stroke={stroke}
			strokeWidth={strokeWidth}
			strokeLinejoin="round"
			strokeLinecap="round"
		/>
	);
}

/** The week under the cursor, in the look of the Caja tooltip. */
function WeekReadout({ active, payload }: TooltipContentProps) {
	const { t, i18n } = useTranslation();
	const row = payload[0]?.payload as TimelineRow | undefined;
	if (!active || !row) return null;
	return (
		<div role="status" className={tooltipSurface}>
			<strong className="block font-bold">
				{t("ranking.weekPlace", { place: row.place })}
			</strong>
			<span className="block">
				{t("ranking.weekPoints", { count: row.points })}
			</span>
			<span className="block text-muted">
				{rankingWeek(row.year, row.week, i18n.language)}
			</span>
		</div>
	);
}

/** Every week for the screen reader, the latest first. */
function WeekTable({ rows }: { rows: readonly TimelineRow[] }) {
	const { t, i18n } = useTranslation();
	return (
		<div className="sr-only">
			<table aria-label={t("ranking.weeks")}>
				<thead>
					<tr>
						<th scope="col">{t("ranking.week")}</th>
						<th scope="col">{t("ranking.place")}</th>
						<th scope="col">{t("ranking.points")}</th>
					</tr>
				</thead>
				<tbody>
					{[...rows].reverse().map(({ slot, year, week, place, points }) => (
						<tr key={slot}>
							<th scope="row">{rankingWeek(year, week, i18n.language)}</th>
							<td>{place}</td>
							<td>{points}</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}
