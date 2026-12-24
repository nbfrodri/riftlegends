import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type KeyboardEvent, type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { type CardGroup, type CardItem, sentences } from "./card-groups";
import { type Found, findLit, type Lit, type OnLight } from "./lit";
import {
	arcPath,
	type GroupArc,
	HUB,
	leaderPath,
	placeLabels,
	RIM,
	RING,
	reach,
	ringTextPath,
	slicePath,
	spread,
	translate,
	widest,
} from "./wheel-geometry";

// The wheel of the cards (#2002): a wedge for each attribute or stat, by
// groups. Whatever is under the mouse or the arrow keys lights up and its
// figure takes the hub; its detail goes wherever the view has room for it,
// never over the wheel.

/** `plain`: the groups' names; `named`: every name; `versus`: the widest gaps. */
export type WheelMode = "plain" | "named" | "versus";

const BOX: Record<WheelMode, string> = {
	plain: "-210 -210 420 420",
	named: "-322 -236 644 472",
	versus: "-310 -212 656 424",
};
/** Names of two lines when comparing; how far up and down they go. */
const NAMES = {
	named: { line: 19, end: 226 },
	versus: { line: 38, end: 190 },
};
const WIDEST = 6;
const TRIM = 0.012;
const FADE =
	"transition-opacity duration-[120ms] ease-out motion-reduce:transition-none";

/** Bright for what stands out, quiet for the rest, red for what is low. */
const tone = (value: number) =>
	value >= 85
		? "var(--color-good)"
		: value >= 75
			? "color-mix(in srgb, var(--color-good) 62%, var(--color-panel))"
			: value <= 45
				? "var(--color-bad)"
				: "color-mix(in srgb, var(--color-muted) 55%, var(--color-panel))";

interface Spoke {
	readonly item: CardItem;
	readonly group: CardGroup;
	readonly arc: GroupArc["wedges"][number];
	readonly mid: number;
}

interface WheelProps {
	groups: readonly CardGroup[];
	mode: WheelMode;
	/** The value at the hub: attributes start at 40, percentiles at 0. */
	floor: number;
	/** What the wheel is of. */
	label: string;
	/** Names the list that the screen reader has instead. */
	reading: string;
	/** Who the averages are of. */
	against?: string | undefined;
	/** Of the person and, comparing, of the other. */
	names: readonly string[];
	/** In the hub while nothing is lit. */
	hub: ReactNode;
	lit: Lit | null;
	onLight: OnLight;
}

export function Wheel(props: WheelProps) {
	const { groups, label, lit, onLight } = props;
	const { t } = useTranslation();
	const read = useReading(props);
	const items = groups.flatMap((group) => group.items);
	const found = findLit(groups, lit);
	const index = Math.max(
		0,
		items.findIndex(({ key }) => key === lit?.key),
	);
	const lightAt = (next: number) => {
		const item = items.at(next % items.length);
		if (item) onLight({ key: item.key, by: "wheel" });
	};
	const current = items[index];
	return (
		<div className="relative size-full">
			{/* A slider under the drawing: one stop, moved with the arrow keys. */}
			<input
				type="range"
				min={0}
				max={items.length - 1}
				value={index}
				onChange={(event) => lightAt(event.target.valueAsNumber)}
				onKeyDown={(event) =>
					steer(event, { index, last: items.length - 1, lit, lightAt, onLight })
				}
				onFocus={() => lightAt(index)}
				onBlur={() => onLight(null)}
				aria-label={label}
				aria-valuetext={current && read.item(current)}
				aria-description={t("card.wheel.keys")}
				className="peer sr-only"
			/>
			<Drawing {...props} found={found} />
			<ul aria-label={props.reading} className="sr-only">
				{groups.map((group) => (
					<li key={group.key}>{read.group(group)}</li>
				))}
			</ul>
		</div>
	);
}

/** Moves along the wheel; Escape puts it out before it closes the card. */
function steer(
	event: KeyboardEvent,
	{
		index,
		last,
		lit,
		lightAt,
		onLight,
	}: {
		index: number;
		last: number;
		lit: Lit | null;
		lightAt: (index: number) => void;
		onLight: OnLight;
	},
) {
	const to = {
		ArrowRight: index + 1,
		ArrowDown: index + 1,
		ArrowLeft: index - 1,
		ArrowUp: index - 1,
		Home: 0,
		End: last,
	}[event.key];
	if (to !== undefined) lightAt(to);
	else if (event.key === "Escape" && lit) onLight(null);
	else return;
	event.preventDefault();
	event.stopPropagation();
}

/** The wheel in words. */
function useReading({ against, names }: WheelProps) {
	const { t } = useTranslation();
	const [own, other] = names;
	const named = (name: string | undefined, value: string | undefined) =>
		name &&
		value !== undefined &&
		t("draft.board.averageValue", { name, value });
	const guessed = (item: CardItem) =>
		item.estimated ? ` (${t("staff.estimatedText")})` : "";
	return {
		item: (item: CardItem) =>
			sentences([
				...(other
					? [
							item.full,
							named(own, item.figure),
							named(other, item.otherFigure ?? "—"),
						]
					: [named(item.full, item.figure)]),
				item.what,
				named(against, item.meanFigure),
				item.place,
				...item.notes,
				item.estimated && named(t("draft.board.estimated"), item.estimated),
			]),
		group: ({ name, average, otherAverage, items }: CardGroup) => {
			const pair = (a: ReactNode, b: ReactNode) =>
				[a, other && b].filter((part) => part || part === 0).join(" / ");
			const head = [name, pair(average, otherAverage)].filter(Boolean);
			return `${head.join(" ")}: ${items
				.map(
					(item) =>
						`${item.full} ${pair(item.figure, item.otherFigure)}${guessed(item)}`,
				)
				.join(", ")}`;
		},
	};
}

function Drawing(props: WheelProps & { found: Found | undefined }) {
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
		<svg
			viewBox={BOX[mode]}
			aria-hidden="true"
			className="size-full select-none peer-focus-visible:outline-2 peer-focus-visible:outline-action"
		>
			<g onPointerLeave={() => onLight(null)}>
				{/* Between two wedges is still the wheel, so nothing flickers. */}
				<circle r={RING.outer} fill="transparent" />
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
					placeLabels(named, NAMES[mode].line, NAMES[mode].end).map((label) => (
						<Name key={label.item.key} {...props} mode={mode} label={label} />
					))}
				<foreignObject x={-HUB} y={-HUB} width={2 * HUB} height={2 * HUB}>
					<div
						data-slot="hub"
						className="grid size-full place-content-center justify-items-center"
					>
						<Hub {...props} />
					</div>
				</foreignObject>
			</g>
		</svg>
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

type PartProps = WheelProps & { found: Found | undefined };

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
	const id = useId();
	const versus = mode === "versus";
	return (
		<g
			data-group={group.key}
			{...light(found, found?.group === group)}
			onPointerEnter={() =>
				onLight({ key: group.key, group: true, by: "wheel" })
			}
			className={cn("group/ring data-dim:opacity-45", FADE)}
		>
			<path
				d={slicePath(arc, RING.outer, { inner: RING.inner })}
				className="fill-surface group-data-lit/ring:fill-line"
			/>
			<path id={id} fill="none" d={ringTextPath(arc)} />
			<text
				className={cn(
					"fill-text",
					mode === "named" ? "text-[14px]" : "text-[17px]",
				)}
				textAnchor="middle"
			>
				<textPath href={`#${id}`} startOffset="50%">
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
				</textPath>
			</text>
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
			onPointerEnter={() => onLight({ key: item.key, by: "wheel" })}
			className={cn("group/wedge data-dim:opacity-25", FADE)}
		>
			<path
				d={slicePath(arc, RIM)}
				className="fill-transparent group-data-lit/wedge:fill-surface"
			/>
			{item.value !== null && (
				<path
					d={slicePath(arc, length, { trim: TRIM })}
					fill={versus ? "var(--color-action)" : tone(item.value)}
					fillOpacity={versus && !on ? (strong ? 0.8 : 0.4) : 1}
				/>
			)}
			{versus && item.other != null && (
				<path
					d={arcPath(arc, reach(item.other, floor), TRIM)}
					fill="none"
					stroke="var(--color-warn)"
					strokeWidth={4}
				/>
			)}
			{mode === "named" && floor > 0 && item.value !== null && (
				<text
					transform={translate(Math.max(length - 13, HUB + 22), mid)}
					dy="0.36em"
					textAnchor="middle"
					className={cn(
						"font-bold text-[14px]",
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
	label,
	mode,
	floor,
	found,
	onLight,
}: PartProps & {
	mode: "named" | "versus";
	label: Spoke & { x: number; y: number; right: boolean };
}) {
	const { item, x, y, right } = label;
	const versus = mode === "versus";
	const on = isLit(found, label);
	const edge = x + (right ? 1 : -1) * (versus ? 12 : 5);
	return (
		<g
			data-name={item.key}
			{...light(found, on)}
			onPointerEnter={() => onLight({ key: item.key, by: "wheel" })}
			className={cn("group/name data-dim:opacity-40", FADE)}
		>
			{!versus && (
				<path
					d={leaderPath(label)}
					strokeWidth={1.5}
					className="stroke-line group-data-lit/name:stroke-action"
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
			...(item.otherFigure === undefined ? [] : [item.otherFigure]),
		];
	return [group.average, group.otherAverage].flatMap((average) =>
		average == null ? [] : [String(average)],
	);
}

/** In px, so that it does not leave the hub. */
const fit = (text: string, most: number) =>
	Math.min(most, Math.floor((2 * HUB - 6) / (text.length * 0.74)));
