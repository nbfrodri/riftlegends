import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import {
	type KeyboardEvent,
	type MouseEvent,
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../../assets/league-logo";
import { TeamCrest } from "../../draft/team-crest";
import { competitionLogoId } from "../names";
import type { ScheduleSlot } from "../schedule-view";
import { resultOf } from "../series-result";
import {
	type CalendarMode,
	clampDay,
	dayInWords,
	dayNumber,
	firstDay,
	monthWeeks,
	periodOf,
	stepDay,
	weekdayName,
	weekdayOf,
	yearLength,
} from "./calendar-dates";
import { seriesThatFit } from "./month-fit";
import {
	formatText,
	groupRoundText,
	groupSeries,
	isPlayed,
	orderOf,
	type SeriesGroup,
	type SeriesNames,
	seriesLabel,
	sideName,
	slotScore,
	whereText,
} from "./series-text";

// The week and month views of the calendar (#593): a grid of days with one tab
// stop. Arrows move the day, Home and End go to the ends of its week, Page Up
// and Page Down change the period and Enter opens the day. The series inside a
// day open with the mouse; from the keyboard, through the day view.

export interface GridProps {
	mode: Exclude<CalendarMode, "day">;
	year: number;
	today: number | null;
	/** The chosen day: the grid's only tab stop. */
	day: number;
	title: string;
	byDay: ReadonlyMap<number, readonly ScheduleSlot[]>;
	showCompetition: boolean;
	names: SeriesNames;
	/** Set when the keyboard moved the day, to follow it with the focus. */
	follow: { current: boolean };
	onDay: (day: number, mode?: CalendarMode) => void;
	onOpen: (slot: ScheduleSlot) => void;
}

const keySteps: Record<string, number> = {
	ArrowLeft: -1,
	ArrowRight: 1,
	ArrowUp: -7,
	ArrowDown: 7,
};

function navigationDay(
	key: string,
	{ mode, year, day }: GridProps,
	from: number,
) {
	if (key in keySteps) return day + (keySteps[key] as number);
	switch (key) {
		case "Home":
			return day - weekdayOf(year, day);
		case "End":
			return day + 6 - weekdayOf(year, day);
		case "PageUp":
			return stepDay(mode, year, day, -1, from);
		case "PageDown":
			return stepDay(mode, year, day, 1, from);
		default:
			return undefined;
	}
}

export function CalendarGrid(props: GridProps) {
	const { mode, year, day, title, follow, onDay } = props;
	const { i18n } = useTranslation();
	const grid = useRef<HTMLDivElement>(null);
	const weeks =
		mode === "week"
			? [
					Array.from(
						{ length: 7 },
						(_, i) => periodOf("week", year, day).first + i,
					),
				]
			: monthWeeks(year, day);
	const from = firstDay(year, props.today);
	const length = yearLength(year);
	const rowHeight = useMonthRowHeight(
		grid,
		mode === "month" ? weeks.length : 0,
	);
	const fit = seriesThatFit(rowHeight, props.showCompetition);

	useEffect(() => {
		if (!follow.current) return;
		follow.current = false;
		grid.current
			?.querySelector<HTMLElement>(`[role="gridcell"][data-day="${day}"]`)
			?.focus();
	}, [day, follow]);

	function onKeyDown(event: KeyboardEvent<HTMLTableElement>) {
		const target = event.target as HTMLElement;
		if (target.getAttribute("role") !== "gridcell") return;
		if (event.key === "Enter" || event.key === " ") {
			event.preventDefault();
			onDay(day, "day");
			return;
		}
		const next = navigationDay(event.key, props, from);
		if (next === undefined) return;
		event.preventDefault();
		follow.current = true;
		onDay(clampDay(year, next, from));
	}

	return (
		<div ref={grid} className="scroll-edge min-h-0 flex-1 overflow-y-auto">
			<table
				// biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: WAI-ARIA grid pattern (date grid) on a table.
				role="grid"
				aria-label={title}
				onKeyDown={onKeyDown}
				// Separate borders, drawn by each cell: collapsed ones belong to the
				// table, scroll away under the sticky day names and leave a gap (#608).
				className="h-full w-full table-fixed border-separate border-spacing-0"
			>
				<thead>
					<tr>
						{weeks[0]?.map((d) => (
							<th
								key={d}
								scope="col"
								className={cn(
									"sticky top-0 z-10 border-line border-t border-r border-b bg-panel first:border-l px-2 py-1.5 text-left font-semibold text-[12px] text-muted uppercase tracking-[0.055em]",
									d === props.today && "text-text",
								)}
							>
								{mode === "week"
									? `${weekdayName(year, d, i18n.language)} ${dayNumber(year, d, i18n.language)}`
									: weekdayName(year, d, i18n.language)}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{weeks.map((week) => (
						<tr
							key={week[0]}
							className={mode === "month" ? "h-[64px]" : undefined}
						>
							{week.map((d) =>
								d < from || d >= length ? (
									<td
										key={d}
										tabIndex={-1}
										// biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: a day outside the season year, never focused.
										role="gridcell"
										data-day={d}
										aria-disabled="true"
										className="border-line border-r border-b bg-canvas first:border-l"
									/>
								) : (
									<DayCell key={d} {...props} cell={d} fit={fit} />
								),
							)}
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}

/**
 * The height the grid gives each week of the month: its panel less the day
 * names, shared by its weeks. Zero until measured, and outside the month.
 */
function useMonthRowHeight(
	panel: { current: HTMLDivElement | null },
	weeks: number,
) {
	const [height, setHeight] = useState(0);
	useLayoutEffect(() => {
		const element = panel.current;
		if (!element || weeks === 0) return;
		const measure = () => {
			const names = element.querySelector("thead")?.offsetHeight ?? 0;
			setHeight((element.clientHeight - names) / weeks);
		};
		measure();
		if (typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	}, [panel, weeks]);
	return weeks === 0 ? 0 : height;
}

function daySeries(
	series: readonly ScheduleSlot[],
	month: boolean,
	fit: number,
) {
	// The month shows the leagues of the day and the series that fit its row
	// (#990); the rest are «N more», next to the day number.
	const shown = month ? series.slice(0, fit) : series;
	const hidden = series.length - shown.length;
	const leagues = [...new Set(series.map(({ competition }) => competition))];
	return { shown, hidden, leagues };
}

function isInMonth(year: number, day: number, cell: number) {
	const { first, last } = periodOf("month", year, day);
	return cell >= first && cell <= last;
}

function dayLabelKey(count: number) {
	return count
		? "competition.calendar.daySeries"
		: "competition.calendar.dayEmpty";
}

function DayCell({
	cell,
	fit,
	mode,
	year,
	day,
	today,
	byDay,
	showCompetition,
	names,
	onDay,
	onOpen,
}: GridProps & { cell: number; fit: number }) {
	const { t, i18n } = useTranslation();
	const series = byDay.get(cell) ?? [];
	const isToday = cell === today;
	const month = mode === "month";
	const { shown, hidden, leagues } = daySeries(series, month, fit);

	function openDay(event: MouseEvent) {
		event.stopPropagation();
		onDay(cell, "day");
	}

	return (
		// biome-ignore lint/a11y/useKeyWithClickEvents: the grid handles the keys of its cells.
		<td
			// biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: WAI-ARIA grid cell; the grid handles the keys.
			role="gridcell"
			data-day={cell}
			tabIndex={cell === day ? 0 : -1}
			aria-current={isToday ? "date" : undefined}
			aria-label={t(dayLabelKey(series.length), {
				date: dayInWords(year, cell, i18n.language),
				count: series.length,
			})}
			onClick={() => onDay(cell)}
			className={cn(
				"cursor-pointer border-line border-r border-b p-1.5 align-top first:border-l outline-offset-[-2px] focus-visible:outline-2 focus-visible:outline-action",
				isToday ? "bg-surface" : "bg-panel",
			)}
		>
			<div className="flex min-w-0 flex-col gap-1">
				{(month || isToday) && (
					<div className="flex h-4 items-center gap-2 text-[12px] leading-4">
						{mode === "month" && (
							<button
								type="button"
								tabIndex={-1}
								aria-label={t("competition.calendar.openDay", {
									date: dayInWords(year, cell, i18n.language),
								})}
								onClick={openDay}
								className={cn(
									"press cursor-pointer px-0.5 font-semibold tabular-nums hover:bg-line",
									isToday || isInMonth(year, day, cell)
										? "text-text"
										: "text-muted",
								)}
							>
								{dayNumber(year, cell, i18n.language)}
							</button>
						)}
						{isToday && (
							<span className="font-semibold text-text">
								{t("competition.schedule.today")}
							</span>
						)}
						{hidden > 0 && (
							<button
								type="button"
								tabIndex={-1}
								onClick={openDay}
								className="press ml-auto cursor-pointer px-0.5 text-muted hover:bg-line hover:text-text"
							>
								{t("competition.calendar.more", { count: hidden })}
							</button>
						)}
					</div>
				)}
				{month && showCompetition && leagues.length > 0 && (
					<ul
						aria-label={t("competition.calendar.leagues")}
						className="flex h-3.5 min-w-0 items-center gap-1 overflow-hidden"
					>
						{leagues.map((id) => (
							<Tooltip key={id} content={names.competition(id)}>
								<li className="shrink-0">
									<LeagueLogo
										id={competitionLogoId(id)}
										name={names.competition(id)}
										className="size-3.5"
									/>
								</li>
							</Tooltip>
						))}
					</ul>
				)}
				{month ? (
					<div className="flex min-w-0 flex-col gap-0.5 px-0.5 text-[12px]">
						{shown.map((slot) => (
							<MatchLine
								key={slot.id}
								slot={slot}
								names={names}
								compact
								onOpen={onOpen}
							/>
						))}
					</div>
				) : (
					groupSeries(shown).map((group) => (
						<GroupBlock
							key={group.key}
							group={group}
							names={names}
							showCompetition={showCompetition}
							onOpen={onOpen}
						/>
					))
				)}
			</div>
		</td>
	);
}

/** A played series opens on click; the others are only shown. */
function Openable({
	slot,
	names,
	className,
	children,
	onOpen,
}: {
	slot: ScheduleSlot;
	names: SeriesNames;
	className: string;
	children: ReactNode;
	onOpen: (slot: ScheduleSlot) => void;
}) {
	const { t } = useTranslation();
	const label = seriesLabel(t, names, slot);
	return (
		<Tooltip heading={whereText(t, names, slot)} content={label}>
			{isPlayed(slot) ? (
				<button
					type="button"
					tabIndex={-1}
					data-series={slot.id}
					aria-label={label}
					onClick={(event) => {
						event.stopPropagation();
						onOpen(slot);
					}}
					className={cn(
						className,
						"press w-full cursor-pointer text-left hover:bg-line",
					)}
				>
					{children}
				</button>
			) : (
				<div data-series={slot.id} className={className}>
					{children}
				</div>
			)}
		</Tooltip>
	);
}

/** One small muted line: text on the left and a detail on the right. */
function ContextLine({
	children,
	end,
}: {
	children: ReactNode;
	end?: ReactNode;
}) {
	return (
		<span className="flex min-w-0 items-center justify-between gap-1.5 text-[11px] text-muted leading-[1.3]">
			<span className="flex min-w-0 items-center gap-1">{children}</span>
			{end && <span className="shrink-0 whitespace-nowrap">{end}</span>}
		</span>
	);
}

/**
 * The series of one day that share competition and stage (#679): a header
 * says competition (only when several are shown), stage, round and format
 * once; below, one line per series with its teams.
 */
function GroupBlock({
	group,
	names,
	showCompetition,
	onOpen,
}: {
	group: SeriesGroup;
	names: SeriesNames;
	showCompetition: boolean;
	onOpen: (slot: ScheduleSlot) => void;
}) {
	const { t } = useTranslation();
	const [first] = group.series;
	if (!first) return null;
	const competition = names.competition(first.competition);
	const stage = <span className="truncate">{names.stage(first).stage}</span>;
	const roundName = groupRoundText(t, group);
	const round = roundName && (
		<span className="truncate text-text">{roundName}</span>
	);
	const format = formatText(t, first);
	const logo = showCompetition && (
		<>
			<LeagueLogo
				id={competitionLogoId(first.competition)}
				name={competition}
				className="size-3.5"
			/>
			<span className="shrink-0 font-semibold text-text">{competition}</span>
		</>
	);
	return (
		<div
			data-group
			className="grid gap-0.5 border border-line bg-panel px-1.5 py-1 text-[13px]"
		>
			{logo && <ContextLine end={format}>{logo}</ContextLine>}
			<ContextLine end={logo ? undefined : format}>{stage}</ContextLine>
			{round && <ContextLine>{round}</ContextLine>}
			{group.series.map((slot) => (
				<MatchLine key={slot.id} slot={slot} names={names} onOpen={onOpen} />
			))}
		</div>
	);
}

/**
 * A series in one line: both teams mirrored around the score or «vs». The
 * month's lines have a fixed height, the one `seriesThatFit` counts.
 */
function MatchLine({
	slot,
	names,
	compact = false,
	onOpen,
}: {
	slot: ScheduleSlot;
	names: SeriesNames;
	compact?: boolean;
	onOpen: (slot: ScheduleSlot) => void;
}) {
	const { t } = useTranslation();
	const order = orderOf(names, slot);
	const side = (index: 0 | 1, left: boolean) => {
		const id = slot.teams[index];
		const name = sideName(t, names, slot, index, true);
		const result = resultOf(slot.winner, id);
		return (
			<span
				className={cn(
					"flex min-w-0 items-center gap-1",
					left && "flex-row-reverse justify-start text-right",
				)}
			>
				{id && <TeamCrest id={id} name={name} className="h-3.5 w-3.5" />}
				{result === "won" ? (
					<strong className="truncate font-bold">{name}</strong>
				) : (
					<span
						className={cn(
							"truncate",
							(result === "lost" || !id) && "text-muted",
						)}
					>
						{name}
					</span>
				)}
			</span>
		);
	};
	return (
		<Openable
			slot={slot}
			names={names}
			onOpen={onOpen}
			className={cn(
				"grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2",
				compact ? "h-4 leading-4" : "py-px leading-[1.35]",
			)}
		>
			{side(order[0], true)}
			<span
				className={cn(
					"tabular-nums",
					isPlayed(slot) ? "font-display" : "text-[11px] text-muted",
				)}
			>
				{slotScore(names, slot) || t("competition.calendar.versus")}
			</span>
			{side(order[1], false)}
		</Openable>
	);
}
