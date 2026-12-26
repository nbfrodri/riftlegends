import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { Face } from "../club/club-people";
import { CardRadio } from "./card-radio";
import { EventLogo } from "./event-logo";
import type { PastClub } from "./history-view";
import { type ChartYear, coachSpells, placeLayout } from "./place-layout";
import { useFinish } from "./use-finish";
import { yearText } from "./year-text";

/** Under the chart: the years, then the head coaches. */
const YEARS = 26;
const COACHES = 42;

/** The place of a club each year, with its trophies and its head coaches. */
export function PlaceChart({
	club,
	years,
	league,
	careerFrom,
	year,
	onPick,
}: {
	club: PastClub;
	/** In a row. */
	years: readonly ChartYear[];
	league: string;
	/** The first year of the career: the others are real. */
	careerFrom: number;
	/** The chosen one. */
	year: number;
	onPick: (year: number) => void;
}) {
	const { t } = useTranslation();
	const group = useId();
	const layout = placeLayout(years);
	const { columns, floor } = layout;
	const first = years[0]?.year ?? careerFrom;
	const wide = 100 / columns;
	const left = (at: number) => `${(at - first) * wide}%`;
	const ahead = Array.from(
		{ length: columns - years.length },
		(_, at) => first + years.length + at,
	);
	return (
		<div
			className="relative shrink-0"
			style={{ height: floor + YEARS + COACHES }}
		>
			<span
				aria-hidden="true"
				className="absolute top-0 bg-panel"
				style={{
					left: left(careerFrom),
					width: `${(first + years.length - careerFrom) * wide}%`,
					height: floor + YEARS,
				}}
			/>
			<PlaceLine years={years} layout={layout} />
			<div
				role="radiogroup"
				aria-label={t("history.yearByYear")}
				className="absolute inset-x-0 top-0 grid"
				style={{
					gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
					height: floor + YEARS,
				}}
			>
				{years.map((entry, at) => (
					<Column
						key={entry.year}
						entry={entry}
						stack={layout.stacks[at] ?? []}
						layout={layout}
						league={league}
						real={entry.year < careerFrom}
						group={group}
						chosen={entry.year === year}
						onPick={() => onPick(entry.year)}
					/>
				))}
				{ahead.map((later) => (
					<span
						key={later}
						aria-hidden="true"
						className="self-end pb-1.5 text-center text-[14px] text-line leading-none"
					>
						{yearText(later, columns)}
					</span>
				))}
			</div>
			{coachSpells(years).map(({ coach, from, to }) => {
				const text = t(from === to ? "history.coachIn" : "history.coachFrom", {
					coach: coach.name,
					from,
					to,
				});
				return (
					<Tooltip key={from} content={text}>
						<span
							role="img"
							aria-label={text}
							className="@container absolute flex h-[38px] items-center gap-2 overflow-hidden bg-surface pr-1.5"
							style={{
								left: left(from),
								width: `calc(${(to - from + 1) * wide}% - 2px)`,
								top: floor + YEARS + 4,
							}}
						>
							<span className="h-full w-[38px] shrink-0 overflow-hidden bg-line">
								<Face
									person={coach}
									club={club}
									kind="staff"
									className="size-full"
								/>
							</span>
							<b className="@min-[80px]:block hidden truncate text-[14px]">
								{coach.name}
							</b>
							<span className="@min-[210px]:block hidden whitespace-nowrap text-[13px] text-muted">
								{t("staff.role.headCoach")}
							</span>
						</span>
					</Tooltip>
				);
			})}
		</div>
	);
}

type Layout = ReturnType<typeof placeLayout>;

/** The line through the places; a year without one breaks it. */
function PlaceLine({
	years,
	layout: { columns, y, floor },
}: {
	years: readonly ChartYear[];
	layout: Layout;
}) {
	const points = years.flatMap(({ place }, at) =>
		place === null ? [] : [[at + 0.5, y(place)] as const],
	);
	const [first, last] = [points[0], points.at(-1)];
	if (!first || !last || points.length < 2) return null;
	const line = points.map((point) => point.join(" ")).join("L");
	return (
		<svg
			aria-hidden="true"
			viewBox={`0 0 ${columns} ${floor}`}
			preserveAspectRatio="none"
			className="absolute inset-x-0 top-0 w-full"
			style={{ height: floor }}
		>
			<path
				d={`M${line}L${last[0]} ${floor}L${first[0]} ${floor}Z`}
				fill="var(--color-action)"
				opacity="0.14"
			/>
			<path
				d={`M${line}`}
				fill="none"
				stroke="var(--color-action)"
				strokeWidth="4"
				strokeLinejoin="round"
				vectorEffect="non-scaling-stroke"
			/>
		</svg>
	);
}

/** A year: its trophies over its place. */
function Column({
	entry: { year, place, titles, lostFinals },
	stack,
	layout: { columns, tile, y, floor },
	league,
	real,
	group,
	chosen,
	onPick,
}: {
	entry: ChartYear;
	stack: Layout["stacks"][number];
	layout: Layout;
	league: string;
	real: boolean;
	group: string;
	chosen: boolean;
	onPick: () => void;
}) {
	const { t } = useTranslation();
	const finish = useFinish();
	const lines = [
		...(place === null
			? []
			: [t("history.placeIn", { place: finish(place), league })]),
		...titles.map(({ name }) => t("history.title", { competition: name })),
		...lostFinals.map(({ name }) =>
			t("history.lostFinal", { competition: name }),
		),
	];
	const yearColor = real ? "font-semibold text-muted" : "";
	return (
		<Tooltip
			heading={String(year)}
			extra={[...lines, ...(real ? [t("history.before")] : [])].map((line) => (
				<span key={line} className="block">
					{line}
				</span>
			))}
		>
			<CardRadio
				group={group}
				label={[year, ...lines].join(". ")}
				checked={chosen}
				onPick={onPick}
				className={cn(
					"block hover:bg-surface/50",
					chosen && "outline-2 outline-action",
				)}
			>
				<span
					aria-hidden="true"
					className="absolute inset-x-0 top-0 flex flex-col items-center justify-end gap-[3px]"
					style={{ height: place === null ? floor - 4 : y(place) - 14 }}
				>
					{stack.map(({ tournament, count, won }) => (
						<Trophy key={`${tournament}${won}`} won={won} size={tile}>
							<EventLogo competition={tournament} className="size-[80%]" />
							{count > 1 && (
								<b className="absolute -right-2 bottom-0 bg-canvas px-0.5 text-[13px] leading-none">
									×{count}
								</b>
							)}
						</Trophy>
					))}
				</span>
				{place !== null && (
					<b
						aria-hidden="true"
						className={cn(
							"absolute left-1/2 grid h-[21px] -translate-x-1/2 -translate-y-1/2 place-items-center px-1.5 font-display text-[13px] text-on-action leading-none",
							place === 1 ? "bg-warn" : "bg-action",
						)}
						style={{ top: y(place) }}
					>
						{finish(place)}
					</b>
				)}
				<b
					aria-hidden="true"
					className={cn(
						"absolute inset-x-0 bottom-1.5 text-center text-[14px] leading-none",
						chosen ? "text-action" : yearColor,
					)}
				>
					{yearText(year, columns)}
				</b>
			</CardRadio>
		</Tooltip>
	);
}

/** A title, or a lost final in grey and dashed. */
const Trophy = ({
	won,
	size,
	children,
}: {
	won: boolean;
	size: number;
	children: ReactNode;
}) => (
	<span
		className={cn(
			"relative grid shrink-0 place-items-center",
			won
				? "bg-line"
				: "border border-muted border-dashed opacity-60 grayscale",
		)}
		style={{ width: size, height: size }}
	>
		{children}
	</span>
);
