import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { ReactNode } from "react";
import type { CardGroup, CardItem } from "./card-groups";
import { ChangeArrow } from "./development";
import type { Found, OnLight } from "./lit";
import { FADE, RingBand, WheelFrame } from "./wheel-frame";
import {
	arcPath,
	type GroupArc,
	HUB,
	leaderPath,
	placeLabels,
	RIM,
	reach,
	slicePath,
	spread,
	translate,
	widest,
} from "./wheel-geometry";

// What the wheel of the cards looks like (#2002), hidden from the screen
// reader: `Wheel` has the keyboard and `WheelReading`, the words.

/** `plain`: the groups' names; `named`: every name; `versus`: the widest gaps. */
type WheelMode = "plain" | "named" | "versus";

const BOX: Record<WheelMode, string> = {
	plain: "-210 -210 420 420",
	named: "-334 -236 668 472",
	versus: "-356 -212 728 424",
};
/** Names of two lines when comparing; how far up and down they go. */
const NAMES = {
	named: { line: 19, end: 226 },
	versus: { line: 38, end: 190 },
};
const WIDEST = 6;
const TRIM = 0.012;
/** The arrow of what changed, before its name. */
const ARROW = 14;

/** The wedge goes dark and its figure, which has to be read, light. */
const DIMMED = cn("group-data-dim/wedge:opacity-25", FADE);

/** Bright for what stands out, quiet for the rest, red for what is low. */
const tone = (value: number) =>
	value >= 85
		? "var(--color-good)"
		: value >= 75
			? "color-mix(in srgb, var(--color-good) 62%, var(--color-panel))"
			: value <= 45
				? "var(--color-bad)"
				: "color-mix(in srgb, var(--color-muted) 62%, var(--color-panel))";

interface Spoke {
	readonly item: CardItem;
	readonly group: CardGroup;
	readonly arc: GroupArc["wedges"][number];
	readonly mid: number;
}

export interface DrawingProps {
	groups: readonly CardGroup[];
	mode: WheelMode;
	/** The value at the hub: attributes start at 40, percentiles at 0. */
	floor: number;
	/** In the hub while nothing is lit. */
	hub: ReactNode;
	onLight: OnLight;
}
type PartProps = DrawingProps & { found: Found | undefined };

export function Drawing(props: PartProps) {
	const { groups, mode, floor, onLight } = props;
	const arcs = spread(groups.map(({ items }) => items.length));
	const spokes = groups.flatMap((group, at) =>
		group.items.flatMap((item, index): Spoke[] => {
			const arc = arcs[at]?.wedges[index];
			return arc ? [{ item, group, arc, mid: arc.mid }] : [];
		}),
	);
	const named = namedSpokes(spokes, mode);
	return (
		<WheelFrame
			box={BOX[mode]}
			hubRadius={HUB}
			hub={<Hub {...props} />}
			onLeave={() => onLight(null)}
		>
			{[floor === 0 ? 50 : 70, 100].map((value) => (
				<circle
					key={value}
					r={reach(value, floor)}
					fill="none"
					stroke="var(--color-line)"
					strokeOpacity={value === 100 ? 1 : 0.7}
				/>
			))}
			{groups.map((group, index) => {
				const arc = arcs[index];
				return (
					arc && (
						<GroupRing key={group.key} {...props} group={group} arc={arc} />
					)
				);
			})}
			{spokes.map((spoke) => (
				<Wedge
					key={spoke.item.key}
					{...props}
					spoke={spoke}
					strong={named.includes(spoke)}
				/>
			))}
			{mode !== "plain" &&
				placeLabels(named, NAMES[mode].line, NAMES[mode].end).map((spot) => (
					<Name key={spot.item.key} {...props} mode={mode} spot={spot} />
				))}
		</WheelFrame>
	);
}

function namedSpokes(spokes: readonly Spoke[], mode: WheelMode) {
	if (mode === "named") return [...spokes];
	if (mode === "plain") return [];
	const wide = widest(
		spokes.map(({ item }) => item),
		WIDEST,
	);
	return spokes.filter(({ item }) => wide.includes(item));
}

/** Lit, dim or, with nothing lit, neither. */
const light = (found: Found | undefined, on: boolean) =>
	found ? (on ? { "data-lit": true } : { "data-dim": true }) : {};
const isLit = (found: Found | undefined, { item, group }: Spoke) =>
	found?.item ? found.item === item : found?.group === group;

function GroupRing({
	group,
	arc,
	mode,
	found,
	onLight,
}: PartProps & { group: CardGroup; arc: GroupArc }) {
	const versus = mode === "versus";
	return (
		<g
			data-group={group.key}
			{...light(found, found?.group === group)}
			onPointerMove={() =>
				onLight({ key: group.key, group: true, by: "wheel" })
			}
			className={cn("group/ring data-dim:opacity-60", FADE)}
		>
			<RingBand
				arc={arc}
				band="fill-surface group-data-lit/ring:fill-line"
				text={mode === "named" ? "text-[14px]" : "text-[17px]"}
			>
				{group.name}
				{group.average !== null && (
					<tspan dx="6" className={cn("font-bold", versus && "fill-action")}>
						{group.average}
					</tspan>
				)}
				{versus && group.otherAverage !== undefined && (
					<tspan dx="6" className="fill-warn font-bold">
						{group.otherAverage}
					</tspan>
				)}
			</RingBand>
		</g>
	);
}

function Wedge({
	spoke,
	strong,
	mode,
	floor,
	found,
	onLight,
}: PartProps & { spoke: Spoke; strong: boolean }) {
	const { item, arc, mid } = spoke;
	const versus = mode === "versus";
	const on = isLit(found, spoke);
	const length = item.value === null ? 0 : reach(item.value, floor);
	return (
		<g
			data-wedge={item.key}
			{...light(found, on)}
			onPointerMove={() => onLight({ key: item.key, by: "wheel" })}
			className="group/wedge"
		>
			<path
				d={slicePath(arc, RIM)}
				className="fill-transparent group-data-lit/wedge:fill-surface"
			/>
			{item.series?.map(({ color, value }, index, series) => {
				if (value === null) return null;
				const step = (arc.to - arc.from) / series.length;
				const from = arc.from + index * step;
				return (
					<path
						key={color}
						d={slicePath({ from, to: from + step, mid }, reach(value, floor), {
							trim: 0.003,
						})}
						fill={color}
						className={DIMMED}
					/>
				);
			})}
			{!item.series && item.value !== null && (
				<path
					d={slicePath(arc, length, { trim: TRIM })}
					fill={versus ? "var(--color-action)" : tone(item.value)}
					fillOpacity={versus && !on ? (strong ? 0.8 : 0.45) : 1}
					className={DIMMED}
				/>
			)}
			{versus && item.other != null && (
				<path
					d={arcPath(arc, reach(item.other, floor), TRIM)}
					fill="none"
					stroke="var(--color-warn)"
					strokeWidth={4}
					className={DIMMED}
				/>
			)}
			{mode === "named" && floor > 0 && item.value !== null && (
				<text
					transform={translate(Math.max(length - 13, HUB + 22), mid)}
					dy="0.36em"
					textAnchor="middle"
					className={cn(
						"font-bold text-[14px] group-data-dim/wedge:fill-muted",
						item.value <= 50 ? "fill-text" : "fill-canvas",
					)}
				>
					{item.value}
				</text>
			)}
		</g>
	);
}

function Name({
	spot,
	mode,
	floor,
	found,
	onLight,
}: PartProps & {
	mode: "named" | "versus";
	spot: Spoke & { x: number; y: number; right: boolean };
}) {
	const { item, x, y, right } = spot;
	const versus = mode === "versus";
	const on = isLit(found, spot);
	const side = right ? 1 : -1;
	const start = x + side * (versus ? 12 : 5);
	const edge = item.change ? start + side * (ARROW + 1) : start;
	return (
		<g
			data-name={item.key}
			{...light(found, on)}
			onPointerMove={() => onLight({ key: item.key, by: "wheel" })}
			className={cn("group/name data-dim:opacity-60", FADE)}
		>
			{!versus && (
				<path
					d={leaderPath(spot)}
					strokeWidth={1.5}
					className="stroke-line group-data-lit/name:stroke-action"
				/>
			)}
			{item.change && (
				<ChangeArrow
					up={item.change.up}
					size={ARROW}
					x={right ? start : start - ARROW}
					y={y - ARROW / 2}
				/>
			)}
			<text
				x={edge}
				y={y}
				dy={versus ? "-0.15em" : "0.34em"}
				textAnchor={right ? "start" : "end"}
				className={cn(
					"fill-text group-data-lit/name:fill-action group-data-lit/name:font-bold",
					versus ? "text-[17px]" : "text-[14px]",
				)}
			>
				{item.name}
				{!versus && floor === 0 && (
					<tspan dx="6" className="font-bold">
						{item.figure}
					</tspan>
				)}
				{versus && (
					<>
						<tspan
							x={edge}
							dy="1.12em"
							className="fill-action font-bold text-[18px]"
						>
							{item.figure}
						</tspan>
						<tspan dx="8" className="fill-warn font-bold text-[18px]">
							{item.otherFigure}
						</tspan>
					</>
				)}
			</text>
		</g>
	);
}

/** The figure of what is lit, or both when comparing. */
function Hub({ found, mode, hub }: PartProps) {
	if (found?.item?.series)
		return (
			<span
				className="font-bold"
				style={{ fontSize: fit(found.item.name, 16) }}
			>
				{found.item.name}
			</span>
		);
	const figures = litFigures(found);
	if (!found || figures.length === 0) return hub;
	const shown = mode === "versus" ? figures : figures.slice(0, 1);
	return (
		<span
			key={found.item?.key ?? found.group.key}
			className={cn(
				"grid justify-items-center gap-1.5 whitespace-nowrap font-bold font-display tabular-nums leading-none tracking-[-0.03em] starting:opacity-40",
				FADE,
			)}
		>
			{shown.map((figure, index) => (
				<span
					key={index === 0 ? "own" : "other"}
					className={cn(
						mode === "versus" && (index === 0 ? "text-action" : "text-warn"),
					)}
					style={{ fontSize: fit(figure, shown.length === 1 ? 34 : 25) }}
				>
					{figure}
				</span>
			))}
		</span>
	);
}

function litFigures(found: Found | undefined): string[] {
	if (!found) return [];
	const { group, item } = found;
	if (item)
		return [
			`${item.figure}${item.estimated ? "*" : ""}`,
			...(item.otherFigure === undefined
				? []
				: [`${item.otherFigure}${item.otherEstimated ? "*" : ""}`]),
		];
	return [group.average, group.otherAverage].flatMap((average) =>
		average == null ? [] : [String(average)],
	);
}

/** In px, so that it does not leave the hub. */
const fit = (text: string, most: number) =>
	Math.min(most, Math.floor((2 * HUB - 6) / (text.length * 0.74)));
