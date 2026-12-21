import {
	type EstimatedTrait,
	LOW_RELEVANCE,
	type PlayerAttribute,
	type Role,
	type SeriesOptions,
} from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { ChevronRight } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { usePhotoSrc } from "../../assets";
import {
	ATTRIBUTE_AREAS,
	areaAverage,
	SHORT_ATTRIBUTES,
} from "../../attribute-areas";
import { levelColor, levelFill, levelOf } from "../../level-scale";
import { ChampionPortrait } from "../champion-portrait";
import { useDraftContent } from "../session";

type Attributes =
	SeriesOptions["teams"][number]["players"][number]["attributes"];

export function PlayerPortrait({
	id,
	handle,
	kind = "player",
	size = "h-20 w-16 short:h-16 short:w-12",
}: {
	id: string;
	handle: string;
	kind?: "player" | "staff";
	/** Tailwind size classes of the frame; the card's by default. */
	size?: string;
}) {
	const { t } = useTranslation();
	const photo = usePhotoSrc(id, kind);
	const content = useDraftContent();
	const [failed, setFailed] = useState<string>();
	const label = t("draft.board.playerPortrait", { handle });
	const frame = `${size} shrink-0 border border-line bg-surface`;
	return content === "real" && photo && photo !== failed ? (
		<img
			src={photo}
			alt={label}
			className={`${frame} object-cover object-top`}
			onError={() => setFailed(photo)}
		/>
	) : (
		<svg
			role="img"
			aria-label={label}
			viewBox="0 0 64 80"
			className={`${frame} text-muted`}
		>
			<circle cx="32" cy="28" r="11" fill="currentColor" />
			<path d="M12 64v-5c0-10 8-17 20-17s20 7 20 17v5z" fill="currentColor" />
		</svg>
	);
}

/**
 * Type and spacing of the card's sections: `panel` for the draft's compact
 * panel, `dialog` for the large Database card, which scales with the window
 * (#544). Each area is a card and each attribute has a short bar (#558).
 */
type CardSize = "panel" | "dialog";
const CARD = {
	panel: {
		grid: "gap-2",
		card: "px-2.5 py-2",
		heading: "mb-1 text-[12px]",
		rows: "text-[12px] leading-[1.35]",
		row: "pb-[9px]",
		bar: "bottom-[4px] h-[3px]",
		pool: "mt-3",
		title: "mb-2 text-[12px]",
		groups: "gap-5",
		label: "mb-1 text-[12px]",
		list: "gap-2",
		item: "w-8",
		portrait: "ban",
		mbar: "mt-1 h-[3px]",
		mastery: "text-[11px]",
	},
	dialog: {
		grid: "mt-[clamp(6px,1.1vh,14px)] gap-[clamp(8px,1vw,16px)]",
		card: "px-[clamp(10px,0.8vw,14px)] py-[clamp(6px,1.1vh,14px)]",
		heading: "mb-[clamp(2px,0.5vh,8px)] text-[clamp(14px,2.2vh,19px)]",
		rows: "text-[clamp(13px,2vh,16px)] leading-[1.2]",
		row: "pb-[clamp(8px,1.2vh,15px)]",
		bar: "bottom-[clamp(3px,0.5vh,7px)] h-[clamp(3px,0.5vh,5px)]",
		pool: "",
		title: "mb-[clamp(4px,1vh,10px)] text-[clamp(14px,2.2vh,19px)]",
		groups: "gap-[clamp(20px,3vw,48px)]",
		label: "mb-[clamp(4px,0.8vh,10px)] text-[clamp(14px,2.2vh,18px)]",
		list: "gap-[clamp(8px,1vw,14px)]",
		item: "w-[clamp(40px,7vh,76px)]",
		portrait: "card",
		mbar: "mt-1 h-[clamp(3px,0.5vh,5px)]",
		mastery: "text-[clamp(13px,2vh,17px)]",
	},
} as const satisfies Record<CardSize, Record<string, string>>;

/** A short bar under a value, as wide as the value out of 100. */
function LevelBar(props: {
	slot: "level-bar" | "mastery-bar";
	value: number;
	fill: string;
	className: string;
}) {
	return (
		<span
			aria-hidden="true"
			data-slot={props.slot}
			className={`block bg-line/60 ${props.className}`}
		>
			<span
				className={`block h-full ${props.fill}`}
				style={{ width: `${props.value}%` }}
			/>
		</span>
	);
}

/**
 * A collapsible bar above the board. Open, its content drops over the board
 * and scrolls inside, so neither the board nor the page moves (#430).
 */
export function InspectionPanel(props: {
	id: string;
	title: string;
	note?: ReactNode;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	children: ReactNode;
}) {
	return (
		<details
			id={props.id}
			aria-labelledby={`${props.id}-title`}
			open={props.open}
			onToggle={(event) => props.onOpenChange(event.currentTarget.open)}
			className="group relative min-w-0 bg-panel px-[15px] py-3"
		>
			<summary className="flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
				<ChevronRight
					aria-hidden="true"
					className="size-4 shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none"
				/>
				<span
					id={`${props.id}-title`}
					className="font-bold font-display text-[17px] tracking-heading"
				>
					{props.title}
				</span>
				{props.note && (
					<span className="ml-auto flex items-center gap-1.5 text-[13px] text-muted">
						{props.note}
					</span>
				)}
			</summary>
			<div
				data-slot="panel-body"
				className="absolute inset-x-0 top-full z-30 max-h-[min(62vh,440px)] scroll-edge overscroll-contain border-line border-t bg-panel pr-[7px] pb-3 pl-[15px] shadow-[0_12px_32px_rgb(0_0_0/0.45)]"
				// biome-ignore lint/a11y/noNoninteractiveTabindex: the panel's body scrolls by keyboard.
				tabIndex={0}
			>
				{props.children}
			</div>
		</details>
	);
}

/** The short label of an attribute, when it has one different from its name. */
function shortLabel(attribute: PlayerAttribute, t: Translate) {
	if (!(SHORT_ATTRIBUTES as readonly PlayerAttribute[]).includes(attribute))
		return undefined;
	const short = t(
		`draft.board.attrShort.${attribute as (typeof SHORT_ATTRIBUTES)[number]}`,
	);
	return short === t(`draft.board.attr.${attribute}`) ? undefined : short;
}

/** What an attribute means; behind a short label it starts with the full name. */
function attributeHelp(attribute: PlayerAttribute, t: Translate) {
	const help = t(`draft.board.attrHelp.${attribute}`);
	return shortLabel(attribute, t)
		? `${t(`draft.board.attr.${attribute}`)}. ${help}`
		: help;
}

/** An attribute's short label, with its full name for the screen reader (#1039). */
function AttributeName({ attribute }: { attribute: PlayerAttribute }) {
	const { t } = useTranslation();
	const full = t(`draft.board.attr.${attribute}`);
	const short = shortLabel(attribute, t);
	if (!short) return full;
	return (
		<>
			<span aria-hidden="true">{short}</span>
			<span className="sr-only">{full}</span>
		</>
	);
}

/** The average of an area next to its title (#858), on the level scale. */
function AreaAverage({ value }: { value: number }) {
	const { t } = useTranslation();
	const level = levelOf(value);
	return (
		<Tooltip content={t("draft.board.areaAverageHelp")}>
			<p
				data-slot="area-average"
				className={`font-bold tabular-nums ${levelColor[level]}`}
			>
				<span className="sr-only">{t("draft.board.areaAverage")} </span>
				{value}
				<span className="sr-only"> {t(`draft.board.level.${level}`)}</span>
			</p>
		</Tooltip>
	);
}

/**
 * A thin mark across an attribute's bar at a role average (#865), in the
 * color of the radar's second shape, with the number in its tooltip.
 */
function AverageMark({
	label,
	value,
	className,
}: {
	label: string;
	value: number;
	className: string;
}) {
	return (
		<span
			aria-hidden="true"
			className={`pointer-events-none absolute inset-x-0 ${className}`}
		>
			<Tooltip content={label}>
				<span
					data-slot="average-mark"
					className="pointer-events-auto absolute -inset-y-[5px] w-3 -translate-x-1/2"
					style={{ left: `${value}%` }}
				>
					<span className="absolute inset-y-0 left-1/2 w-[2px] -translate-x-1/2 bg-warn shadow-[0_0_0_1px_var(--color-canvas)]" />
				</span>
			</Tooltip>
		</span>
	);
}

/** What a player's attributes are compared with on the bars (#865). */
export interface AttributeAverage {
	name: string;
	attributes: Attributes;
}

/**
 * U5: a player's attributes by area. Estimated values (not measurable with
 * stats) keep their level color and carry a small asterisk, explained in its
 * tooltip (#858); attributes that matter little for the player's role are
 * dimmed and explained. Each name explains the attribute in its tooltip. An
 * average, when given, marks each bar at its value (#865).
 */
export function PlayerAttributes({
	attributes,
	role,
	estimated = [],
	size = "panel",
	average,
}: {
	attributes: Attributes;
	role: Role;
	estimated?: readonly EstimatedTrait[] | undefined;
	size?: CardSize;
	average?: AttributeAverage | undefined;
}) {
	const { t } = useTranslation();
	return (
		<AttributeGrid
			attributes={attributes}
			areas={ATTRIBUTE_AREAS}
			size={size}
			estimated={estimated}
			minor={new Set<PlayerAttribute>(LOW_RELEVANCE[role])}
			average={average}
			heading={(area) => t(`draft.board.area.${area}`)}
			name={(attribute) => <AttributeName attribute={attribute} />}
			help={(attribute) => attributeHelp(attribute, t)}
		/>
	);
}
export function AttributeGrid<K extends string, A extends string>({
	attributes,
	areas,
	size,
	estimated,
	minor = new Set<K>(),
	compactHeadings = false,
	average,
	heading,
	name,
	help,
}: {
	attributes: Readonly<Record<K, number>>;
	areas: readonly (readonly [A, readonly K[]])[];
	size: CardSize;
	estimated: readonly string[];
	minor?: Set<K>;
	compactHeadings?: boolean;
	average?:
		| { name: string; attributes: Readonly<Record<K, number>> }
		| undefined;
	heading: (area: A) => string;
	name: (attribute: K) => ReactNode;
	help: (attribute: K) => string;
}) {
	const { t } = useTranslation();
	const style = CARD[size];
	const guessed = new Set(estimated);
	return (
		<>
			<div
				className={`${style.grid} grid ${compactHeadings ? "grid-cols-5" : "grid-cols-[minmax(0,1.24fr)_minmax(0,1.04fr)_minmax(0,1fr)_minmax(0,1.12fr)_minmax(0,1.2fr)]"}`}
			>
				{areas.map(([area, keys]) => (
					<section
						key={area}
						className={`border border-line bg-surface/40 ${style.card}`}
					>
						<div
							className={`${style.heading} flex items-baseline justify-between gap-2`}
						>
							<h3
								className={
									compactHeadings
										? "font-bold text-action text-[clamp(13px,1.88vh,15px)]"
										: "font-bold text-action uppercase tracking-wide"
								}
							>
								{heading(area)}
							</h3>
							<AreaAverage value={areaAverage(attributes, keys)} />
						</div>
						<dl className={style.rows}>
							{keys.map((key) => {
								const value = attributes[key];
								const level = levelOf(value);
								return (
									<div
										key={key}
										className={`relative flex justify-between gap-2 ${style.row} ${minor.has(key) ? "opacity-75" : ""}`}
									>
										<Tooltip
											focusable
											heading={
												minor.has(key)
													? t("draft.board.lowRelevance")
													: undefined
											}
											content={help(key)}
										>
											<dt className="min-w-0 whitespace-nowrap text-muted focus-visible:outline-offset-1">
												{name(key)}
											</dt>
										</Tooltip>
										<dd
											className={`font-semibold tabular-nums ${levelColor[level]}`}
										>
											{guessed.has(key) ? (
												<Tooltip
													focusable
													heading={t("draft.board.estimated")}
													content={t("draft.board.estimatedWhy")}
												>
													<span className="relative focus-visible:outline-offset-1">
														{value}
														{/* #858: estimated values keep their level color; only this mark sets them apart. */}
														<span
															aria-hidden="true"
															data-slot="estimated-mark"
															className="absolute top-0 left-full pl-px font-normal text-[0.75em] text-muted leading-none"
														>
															*
														</span>
													</span>
												</Tooltip>
											) : (
												value
											)}
											<span className="sr-only">
												{" "}
												{t(`draft.board.level.${level}`)}
											</span>
											{guessed.has(key) && (
												<span className="sr-only">
													{" "}
													{t("draft.board.estimated")}
												</span>
											)}
											{minor.has(key) && (
												<span className="sr-only">
													{" "}
													{t("draft.board.lowRelevance")}
												</span>
											)}
											{average && (
												<span className="sr-only">
													{" "}
													{t("draft.board.averageValue", {
														name: average.name,
														value: average.attributes[key],
													})}
												</span>
											)}
											<LevelBar
												slot="level-bar"
												value={value}
												fill={levelFill[level]}
												className={`absolute inset-x-0 ${style.bar}`}
											/>
											{average && (
												<AverageMark
													label={t("draft.board.averageValue", {
														name: average.name,
														value: average.attributes[key],
													})}
													value={average.attributes[key]}
													className={style.bar}
												/>
											)}
										</dd>
									</div>
								);
							})}
						</dl>
					</section>
				))}
			</div>
		</>
	);
}

type Pool = SeriesOptions["teams"][number]["players"][number]["pool"];

/** The player's mains, secondary and weak champions with their mastery. */
export function PlayerPool({
	pool,
	names,
	size = "panel",
}: {
	pool: Pool;
	names: ReadonlyMap<string, string>;
	size?: CardSize;
}) {
	const { t } = useTranslation();
	const id = useId();
	const style = CARD[size];
	if (pool.length === 0) return null;
	return (
		<section aria-label={t("draft.board.pool.title")} className={style.pool}>
			<h3
				className={`${style.title} font-bold text-action uppercase tracking-wide`}
			>
				{t("draft.board.pool.title")}
			</h3>
			<div className={`flex flex-wrap ${style.groups}`}>
				{(["main", "secondary", "weak"] as const).map((kind) => {
					const rows = pool.filter((entry) => entry.kind === kind);
					return (
						rows.length > 0 && (
							<div key={kind}>
								<p id={`${id}-${kind}`} className={`${style.label} text-muted`}>
									{t(`draft.board.pool.${kind}`)}
								</p>
								<ul
									aria-labelledby={`${id}-${kind}`}
									className={`flex ${style.list}`}
								>
									{rows.map(({ champion, mastery }) => {
										const name = names.get(champion) ?? champion;
										const level = levelOf(mastery);
										return (
											<li
												key={champion}
												className={`flex flex-col ${style.item} ${kind === "weak" ? "opacity-55" : ""}`}
												aria-label={t("draft.board.pool.mastery", {
													champion: name,
													value: mastery,
												})}
											>
												<Tooltip content={name}>
													<span className="block">
														<ChampionPortrait
															id={champion}
															size={style.portrait}
														/>
													</span>
												</Tooltip>
												<LevelBar
													slot="mastery-bar"
													value={mastery}
													fill={levelFill[level]}
													className={style.mbar}
												/>
												<span
													aria-hidden="true"
													data-slot="mastery-value"
													className={`mt-0.5 text-center font-semibold tabular-nums ${style.mastery} ${levelColor[level]}`}
												>
													{mastery}
												</span>
											</li>
										);
									})}
								</ul>
							</div>
						)
					);
				})}
			</div>
		</section>
	);
}
