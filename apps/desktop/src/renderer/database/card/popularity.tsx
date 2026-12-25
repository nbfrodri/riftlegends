import type {
	CareerPlayerHonours,
	PopularityCourse,
	PopularityParts,
	TodayLevel,
} from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { Crown } from "lucide-react";
import { type ReactElement, type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../../assets/league-logo";
import { competitionLogoId } from "../../competition/names";
import { TrendArrow } from "../../fans/fans-marks";
import { StatsError } from "../stats-error";
import { Block, type CareerPlayer, Honours, usePast } from "./honours";

// How well known a player is today, how he got there and what he is for ever
// (plan 30, fans and prestige; #2019). Today's word goes up and down; the badge
// of a legend, on the photo, is never lost.

const SCALE = 10_000;
const LEVELS = [
	"unknown",
	"known",
	"popular",
	"star",
] as const satisfies readonly TodayLevel[];
const DIRECTION = { up: 1, steady: 0, down: -1 } as const;

const TODAY = [
	["recent", "bg-action"],
	["legacy", "bg-warn"],
	["level", "bg-text"],
] as const satisfies readonly (readonly [
	keyof CareerPlayerHonours["today"]["parts"],
	string,
])[];

/** One decimal, in the language of the player. */
function usePoints() {
	const { i18n } = useTranslation();
	const { format } = new Intl.NumberFormat(i18n.language, {
		maximumFractionDigits: 1,
	});
	return (fixed: number) => format(fixed / SCALE);
}

/** What the picture and its tooltip say, once for both. */
function useReading({ today, course }: CareerPlayerHonours) {
	const { t } = useTranslation();
	const points = usePoints();
	const name = (level: TodayLevel) => t(`player.popularity.level.${level}`);
	const { next, below, forgotten, years, direction } = course;
	return {
		name,
		heading: `${t("player.popularity.title")}: ${name(today.level)}`,
		trend: t(`player.popularity.trend.${direction}`),
		years: t("player.popularity.years", {
			first: years[0]?.year,
			last: years.at(-1)?.year,
		}),
		estimated: years.some(({ estimated }) => estimated)
			? t("player.popularity.estimated")
			: undefined,
		parts: TODAY.filter(([part]) => today.parts[part] > 0).map(
			([part, fill]) => ({
				label: t(`player.popularity.today.${part}`),
				value: points(today.parts[part]),
				fill,
				width: `${(100 * today.parts[part]) / Math.max(1, today.points)}%`,
			}),
		),
		gaps: [
			...(next
				? [
						{
							label: t("player.popularity.next", { level: name(next.level) }),
							value: points(next.missing),
						},
					]
				: []),
			...(below
				? [
						{
							label: t("player.popularity.below", { level: name(below.level) }),
							value: points(below.margin),
						},
					]
				: []),
		],
		forgotten:
			forgotten > 0
				? { label: t("player.popularity.forgotten"), value: points(forgotten) }
				: undefined,
	};
}
type Reading = ReturnType<typeof useReading>;

const spoken = (reading: Reading) =>
	[
		reading.heading,
		reading.trend,
		reading.years,
		reading.estimated,
		...[
			...reading.parts,
			...reading.gaps,
			...(reading.forgotten ? [reading.forgotten] : []),
		].map(({ label, value }) => `${label}: ${value}`),
	]
		.filter(Boolean)
		.join(". ");

const Row = ({
	label,
	value,
	bad,
}: {
	label: string;
	value: string;
	bad?: boolean;
}) => (
	<span className="flex justify-between gap-4">
		<span>{label}</span>
		<b
			className={cn(
				"whitespace-nowrap font-semibold tabular-nums",
				bad && "text-bad",
			)}
		>
			{value}
		</b>
	</span>
);

/** What adds up today, how far the words are and what is being forgotten. */
function Reads({
	reading,
	children,
}: {
	reading: Reading;
	children: ReactElement;
}) {
	const { heading, trend, parts, gaps, forgotten, estimated } = reading;
	return (
		<Tooltip
			heading={heading}
			content={trend}
			side="top"
			extra={
				<span className="mt-1.5 grid w-[270px] gap-1.5">
					{parts.map(({ label, value, fill, width }) => (
						<span key={label} className="grid gap-1">
							<Row label={label} value={value} />
							<span className="h-[5px] bg-line">
								<span className={cn("block h-full", fill)} style={{ width }} />
							</span>
						</span>
					))}
					{gaps.map((gap) => (
						<Row key={gap.label} {...gap} />
					))}
					{forgotten && (
						<span className="block border-line border-t pt-1.5">
							<Row label={forgotten.label} value={`−${forgotten.value}`} bad />
						</span>
					)}
					{estimated && <span className="block text-muted">{estimated}</span>}
				</span>
			}
		>
			{children}
		</Tooltip>
	);
}

/** Today's word, between two people. */
export function Popularity(props: CareerPlayer) {
	const { t } = useTranslation();
	const { data, error, refetch } = usePast(props);
	if (data)
		return (
			<Block title={t("player.popularity.title")}>
				<Word past={data} />
			</Block>
		);
	return error ? <StatsError error={error} refetch={refetch} inline /> : null;
}

/** The curve of his years with what he won, which comes from the same answer. */
export function PopularityAndHonours(props: CareerPlayer) {
	const { t } = useTranslation();
	const { data, error, refetch } = usePast(props);
	if (data)
		return <Course past={data} honours={<Honours {...props} beside />} />;
	if (error) return <StatsError error={error} refetch={refetch} />;
	return <span className="text-[14px] text-muted">{t("draft.loading")}</span>;
}

/** Today's word and its step out of four, between two people. */
function Word({ past }: { past: CareerPlayerHonours }) {
	const reading = useReading(past);
	const level = LEVELS.indexOf(past.today.level);
	return (
		<Reads reading={reading}>
			<div
				role="img"
				aria-label={spoken(reading)}
				// biome-ignore lint/a11y/noNoninteractiveTabindex: the keyboard opens its breakdown.
				tabIndex={0}
				className="grid w-fit gap-2 leading-none"
			>
				<span className="flex items-center gap-1 font-bold font-display text-[15px] tracking-heading">
					{reading.name(past.today.level)}
					<Arrow course={past.course} size={16} />
				</span>
				<span className="flex gap-[3px]">
					{LEVELS.map((step, index) => (
						<span
							key={step}
							data-slot="popularity-step"
							className={cn(
								"h-[7px] w-[26px]",
								index <= level ? "bg-action" : "bg-line",
							)}
						/>
					))}
				</span>
			</div>
		</Reads>
	);
}

const Arrow = ({
	course: { direction },
	size,
}: {
	course: PopularityCourse;
	size: number;
}) =>
	direction === "steady" ? null : (
		<TrendArrow direction={DIRECTION[direction]} size={size} />
	);

/** The size of the curve, px: every word is a floor as high as the others. */
const WIDTH = 256;
const FLOOR = 17;
const HEIGHT = LEVELS.length * FLOOR;
const EDGE = 7;
const CUP = 15;

function Course({
	past,
	honours,
}: {
	past: CareerPlayerHonours;
	honours: ReactNode;
}) {
	const { t } = useTranslation();
	const title = useId();
	const reading = useReading(past);
	const { today, course } = past;
	const { years } = course;
	const level = LEVELS.indexOf(today.level);
	return (
		<section aria-labelledby={title} className="grid gap-3">
			{/* Honours in two lines use the gaps around it: the card has no height to give. */}
			<div className="flex h-[25px] items-center gap-2 leading-none">
				<h3 id={title} className="shrink-0 text-[14px] text-muted">
					{t("player.popularity.title")}
				</h3>
				<b className="font-bold font-display text-[17px] tracking-[-0.03em]">
					{reading.name(today.level)}
				</b>
				<Arrow course={course} size={19} />
				<div className="ml-auto min-w-0">{honours}</div>
			</div>
			<Reads reading={reading}>
				<div
					role="img"
					aria-label={spoken(reading)}
					// biome-ignore lint/a11y/noNoninteractiveTabindex: the keyboard opens its breakdown.
					tabIndex={0}
					className="grid grid-cols-[256px_16px_minmax(0,1fr)] gap-x-2 leading-none"
				>
					<Curve course={course} level={level} />
					<Ladder course={course} />
					<ol
						className="flex flex-col-reverse text-[13px]"
						style={{ height: HEIGHT }}
					>
						{LEVELS.map((name, i) => (
							<li
								key={name}
								className={cn(
									"flex flex-1 items-center text-muted",
									i === level && "font-bold text-action",
									i === level + 1 && "font-semibold text-text",
								)}
							>
								{reading.name(name)}
							</li>
						))}
					</ol>
					<div className="mt-1.5 flex justify-between text-[13px] text-muted tabular-nums">
						<span>{years[0]?.year}</span>
						<span>{years.at(-1)?.year}</span>
					</div>
				</div>
			</Reads>
		</section>
	);
}

const DOT = {
	up: "var(--color-good)",
	steady: "var(--color-action)",
	down: "var(--color-bad)",
};

function Curve({ course, level }: { course: PopularityCourse; level: number }) {
	const fill = useId();
	const { years, direction } = course;
	const step = (WIDTH - 2 * EDGE) / (years.length - 1);
	const points = years.map(({ year, height, cup, estimated }, i) => ({
		year,
		cup,
		estimated,
		x: EDGE + i * step,
		y: HEIGHT - (height / SCALE) * FLOOR,
	}));
	const line = (some: typeof points) =>
		some
			.map(({ x, y }, i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`)
			.join("");
	// The first year of the career ends the estimated stretch.
	const kept = points.findIndex(({ estimated }) => !estimated);
	const today = points.at(-1);
	const cup = Math.max(10, Math.min(CUP, step));
	return (
		<div className="relative" style={{ height: HEIGHT }}>
			<svg
				viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
				className="absolute inset-0 size-full overflow-visible"
				aria-hidden="true"
			>
				<defs>
					<linearGradient id={fill} x1="0" x2="0" y1="0" y2="1">
						<stop offset="0" stopColor="var(--color-action)" stopOpacity=".4" />
						<stop
							offset="1"
							stopColor="var(--color-action)"
							stopOpacity=".12"
						/>
					</linearGradient>
				</defs>
				{LEVELS.map((name, i) => (
					<path
						key={name}
						d={`M0 ${HEIGHT - i * FLOOR}H${WIDTH}`}
						{...(i === level + 1
							? {
									"data-slot": "next",
									stroke: "var(--color-text)",
									strokeDasharray: "3 4",
								}
							: { stroke: "var(--color-line)" })}
					/>
				))}
				<path
					d={`${line(points)}V${HEIGHT}H${EDGE}Z`}
					fill={`url(#${CSS.escape(fill)})`}
				/>
				<g
					fill="none"
					stroke="var(--color-action)"
					strokeWidth="2.5"
					strokeLinejoin="round"
				>
					{kept > 0 && (
						<path
							data-slot="estimated"
							d={line(points.slice(0, kept + 1))}
							strokeWidth="1.5"
							strokeOpacity=".75"
						/>
					)}
					<path d={line(points.slice(Math.max(0, kept)))} />
				</g>
				{today && (
					<circle
						cx={today.x}
						cy={today.y}
						r="6"
						fill={DOT[direction]}
						stroke="var(--color-panel)"
						strokeWidth="2.5"
					/>
				)}
			</svg>
			{points.map(
				({ year, cup: won, x }) =>
					won && (
						<span
							key={year}
							className="absolute bottom-[2px]"
							style={{ left: Math.max(0, x - cup / 2), width: cup }}
						>
							<LeagueLogo
								id={competitionLogoId(won)}
								name=""
								className="size-full"
							/>
						</span>
					),
			)}
		</div>
	);
}

const part = (floor: number, height: number) =>
	`${100 * Math.max(0, Math.min(1, height / SCALE - floor))}%`;

/** The four words filled up to today, with what the year gave or took. */
function Ladder({
	course: { years, direction },
}: {
	course: PopularityCourse;
}) {
	const now = years.at(-1)?.height ?? 0;
	const before = direction === "steady" ? now : (years.at(-2)?.height ?? now);
	return (
		<span
			className="flex flex-col-reverse gap-[2px]"
			style={{ height: HEIGHT }}
		>
			{LEVELS.map((name, i) => (
				<span key={name} className="relative min-h-0 flex-1 bg-line">
					<span
						className={cn(
							"absolute inset-x-0 bottom-0",
							direction === "up" ? "bg-good" : "bg-bad",
						)}
						style={{ height: part(i, Math.max(now, before)) }}
					/>
					<span
						className="absolute inset-x-0 bottom-0 bg-action"
						style={{ height: part(i, Math.min(now, before)) }}
					/>
				</span>
			))}
		</span>
	);
}

const LEGACY = [
	"honours",
	"awards",
	"starterYears",
	"peakLevel",
] as const satisfies readonly (keyof PopularityParts)[];

/** On the photo of whoever won enough to never be forgotten. */
export function LegendBadge({
	small = false,
	...player
}: CareerPlayer & { small?: boolean }) {
	const { t } = useTranslation();
	const points = usePoints();
	const { data } = usePast(player);
	if (data?.popularity.level !== "legend") return null;
	const { parts, starterYears, peakLevel, ...legacy } = data.popularity;
	const name = t("player.popularity.level.legend");
	const why = t("player.popularity.legend");
	const total = t("player.popularity.points", {
		count: legacy.points / SCALE,
		points: points(legacy.points),
	});
	const rows = LEGACY.map((key) => ({
		label: t(`player.popularity.part.${key}`, {
			count: starterYears,
			level: peakLevel,
		}),
		value: points(parts[key]),
	}));
	return (
		<Tooltip
			heading={name}
			content={why}
			extra={
				<span className="mt-1 grid gap-1">
					<span>{total}</span>
					{rows.map((row) => (
						<Row key={row.label} {...row} />
					))}
				</span>
			}
		>
			<b
				role="img"
				aria-label={[
					name,
					why.replace(/\.$/, ""),
					total,
					...rows.map(({ label, value }) => `${label}: ${value}`),
				].join(". ")}
				// biome-ignore lint/a11y/noNoninteractiveTabindex: the keyboard opens its breakdown.
				tabIndex={0}
				className={cn(
					"inline-flex items-center bg-warn font-display text-on-action leading-none tracking-[-0.02em]",
					small
						? "gap-1.5 px-2.5 py-2 text-[14px]"
						: "gap-2 px-3.5 py-2.5 text-[16px]",
				)}
			>
				<Crown size={small ? 16 : 20} strokeWidth={2.5} aria-hidden="true" />
				{name}
			</b>
		</Tooltip>
	);
}
