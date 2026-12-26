import type { CareerNewsSeason, NewsWeekRef } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type KeyboardEvent, useId } from "react";
import { useTranslation } from "react-i18next";

// The line of a season (plan 22; #2044): a bar for each week, as tall as what
// it had to tell, in groups by month. Those that are over are native radios,
// so the arrows walk them; the pointer can also be dragged along the line.

const DAYS = 7;
/** How tall a bar is, in percent of the line. */
const HEIGHT = { ahead: 8, quiet: 16, least: 28, most: 100 };

/** Day 0 is 1 January, as everywhere in a season (plan 12). */
const dateOf = (year: number, day: number) =>
	new Date(Date.UTC(year, 0, 1 + day));

type Week = CareerNewsSeason["weeks"][number];

interface Slot {
	readonly week: number;
	readonly monday: number;
	/** The career has gone past it, so it can be read. */
	readonly isOver: boolean;
	readonly isMonthStart: boolean;
	readonly height: number;
}

/** A place for every week of the year, also those still to come. */
export function lineOf({ year, weeks }: CareerNewsSeason): Slot[] {
	const [first] = weeks;
	if (!first) return [];
	const opening = first.monday - DAYS * first.week;
	const told = new Map(weeks.map((week) => [week.week, week]));
	const busiest = Math.max(1, ...weeks.map(({ weight }) => weight));
	const last = weeks.at(-1)?.week ?? 0;
	const heightOf = (at: number, week: Week | undefined) => {
		// Nothing was played in a week missing among those that are over.
		const isAhead = at < first.week || at > last;
		if (!week && isAhead) return HEIGHT.ahead;
		if (!week?.weight) return HEIGHT.quiet;
		return (
			HEIGHT.least + (HEIGHT.most - HEIGHT.least) * (week.weight / busiest)
		);
	};
	const month = (monday: number) => dateOf(year, monday).getUTCMonth();
	const slots: Slot[] = [];
	for (
		let monday = opening;
		dateOf(year, monday).getUTCFullYear() <= year;
		monday += DAYS
	) {
		const week = slots.length;
		slots.push({
			week,
			monday,
			isOver: told.has(week),
			isMonthStart: week > 0 && month(monday) !== month(monday - DAYS),
			height: heightOf(week, told.get(week)),
		});
	}
	return slots;
}

/** «20–26 de abril»; the opening week also has the whole preseason. */
export function weekLabel(
	t: Translate,
	language: string,
	{ year, week, monday }: NewsWeekRef & { readonly monday: number },
) {
	if (week === 0) return t("career.news.preseason");
	const from = dateOf(year, monday);
	const to = dateOf(year, monday + DAYS - 1);
	const isOneMonth = from.getUTCMonth() === to.getUTCMonth();
	return new Intl.DateTimeFormat(language, {
		day: "numeric",
		month: isOneMonth ? "long" : "short",
		timeZone: "UTC",
	}).formatRange(from, to);
}

/** Home and End go to its ends; the arrows are the radios' own. */
function goToEnd(event: KeyboardEvent<HTMLElement>) {
	const ends: Record<string, number> = { Home: 0, End: -1 };
	const end = ends[event.key];
	if (end === undefined) return;
	event.preventDefault();
	const input = [...event.currentTarget.querySelectorAll("input")].at(end);
	input?.focus();
	input?.click();
}

export function SeasonLine({
	season,
	week: chosen,
	onWeek,
}: {
	season: CareerNewsSeason;
	week: number;
	onWeek: (week: number) => void;
}) {
	const { t, i18n } = useTranslation();
	const name = useId();
	return (
		<div
			role="radiogroup"
			aria-label={t("career.news.week")}
			onKeyDown={goToEnd}
			className="flex h-[clamp(40px,5.8vh,58px)] min-w-0 max-w-[720px] flex-1 select-none"
		>
			{lineOf(season).map((slot) => {
				const { week, isOver, isMonthStart, height } = slot;
				const place = cn(
					"flex grow items-end pr-[2px]",
					isMonthStart && "pl-[4px]",
				);
				const bar = { height: `${height}%` };
				if (!isOver)
					return (
						<span key={week} aria-hidden="true" className={place}>
							<i className="w-full bg-line" style={bar} />
						</span>
					);
				const label = weekLabel(t, i18n.language, {
					...slot,
					year: season.year,
				});
				return (
					<Tooltip key={week} content={label} side="bottom">
						<label
							onPointerEnter={({ buttons }) => buttons === 1 && onWeek(week)}
							className={cn(
								place,
								"group relative cursor-pointer hover:bg-surface has-focus-visible:outline-2 has-focus-visible:outline-action has-focus-visible:outline-offset-2",
							)}
						>
							<input
								type="radio"
								name={name}
								aria-label={label}
								checked={week === chosen}
								onChange={() => onWeek(week)}
								className="peer absolute size-px opacity-0"
							/>
							<i
								className="w-full bg-muted/70 group-hover:bg-text peer-checked:bg-action"
								style={bar}
							/>
						</label>
					</Tooltip>
				);
			})}
		</div>
	);
}
