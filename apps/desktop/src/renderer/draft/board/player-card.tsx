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
import { usePlayerPhotoSrc } from "../../assets";
import {
	ATTRIBUTE_AREAS,
	areaAverage,
	SHORT_ATTRIBUTES,
} from "../../attribute-areas";
import { EstimatedMark } from "../../estimated-mark";
import { levelColor, levelFill, levelOf } from "../../level-scale";
import { ChampionPortrait } from "../champion-portrait";
import { useDraftContent } from "../session";

type Attributes =
	SeriesOptions["teams"][number]["players"][number]["attributes"];

export function PlayerPortrait({
	id,
	handle,
	size = "h-20 w-16 short:h-16 short:w-12",
}: {
	id: string;
	handle: string;
	/** Tailwind size classes of the frame; the card's by default. */
	size?: string;
}) {
	const { t } = useTranslation();
	const photo = usePlayerPhotoSrc(id);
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

/** A short bar under a value, as wide as the value out of 100. */
export function LevelBar(props: {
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
 * U5: a player's attributes by area, in the compact panel of the draft.
 * Estimated values (not measurable with stats) keep their level color and
 * carry a small asterisk, explained in its tooltip (#858); attributes that
 * matter little for the player's role are dimmed and explained. Each name
 * explains the attribute in its tooltip.
 */
export function PlayerAttributes({
	attributes,
	role,
	estimated = [],
}: {
	attributes: Attributes;
	role: Role;
	estimated?: readonly EstimatedTrait[] | undefined;
}) {
	const { t } = useTranslation();
	const guessed = new Set<string>(estimated);
	const minor = new Set<PlayerAttribute>(LOW_RELEVANCE[role]);
	return (
		// The shares follow the longest name of each area in Spanish and
		// English, so none reaches its value.
		<div className="grid grid-cols-[minmax(0,0.84fr)_minmax(0,0.95fr)_minmax(0,1fr)_minmax(0,1.05fr)_minmax(0,1.1fr)] gap-2">
			{ATTRIBUTE_AREAS.map(([area, keys]) => (
				<section
					key={area}
					className="border border-line bg-surface/40 px-2.5 py-2"
				>
					<div className="mb-1 flex items-baseline justify-between gap-2 text-[12px]">
						<h3 className="font-bold text-action uppercase tracking-wide">
							{t(`draft.board.area.${area}`)}
						</h3>
						<AreaAverage value={areaAverage(attributes, keys)} />
					</div>
					<dl className="text-[12px] leading-[1.35]">
						{keys.map((key) => {
							const value = attributes[key];
							const level = levelOf(value);
							return (
								<div
									key={key}
									className={`relative flex justify-between gap-2 pb-[9px] ${minor.has(key) ? "opacity-75" : ""}`}
								>
									<Tooltip
										focusable
										heading={
											minor.has(key) ? t("draft.board.lowRelevance") : undefined
										}
										content={attributeHelp(key, t)}
									>
										<dt className="min-w-0 whitespace-nowrap text-muted focus-visible:outline-offset-1">
											<AttributeName attribute={key} />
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
													<EstimatedMark />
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
										<LevelBar
											slot="level-bar"
											value={value}
											fill={levelFill[level]}
											className="absolute inset-x-0 bottom-[4px] h-[3px]"
										/>
									</dd>
								</div>
							);
						})}
					</dl>
				</section>
			))}
		</div>
	);
}

type Pool = SeriesOptions["teams"][number]["players"][number]["pool"];

/** The player's mains, secondary and weak champions with their mastery. */
export function PlayerPool({
	pool,
	names,
}: {
	pool: Pool;
	names: ReadonlyMap<string, string>;
}) {
	const { t } = useTranslation();
	const id = useId();
	if (pool.length === 0) return null;
	return (
		<section aria-label={t("draft.board.pool.title")} className="mt-3">
			<h3 className="mb-2 font-bold text-[12px] text-action uppercase tracking-wide">
				{t("draft.board.pool.title")}
			</h3>
			<div className="flex flex-wrap gap-5">
				{(["main", "secondary", "weak"] as const).map((kind) => {
					const rows = pool.filter((entry) => entry.kind === kind);
					return (
						rows.length > 0 && (
							<div key={kind}>
								<p id={`${id}-${kind}`} className="mb-1 text-[12px] text-muted">
									{t(`draft.board.pool.${kind}`)}
								</p>
								<ul aria-labelledby={`${id}-${kind}`} className="flex gap-2">
									{rows.map(({ champion, mastery }) => {
										const name = names.get(champion) ?? champion;
										const level = levelOf(mastery);
										return (
											<li
												key={champion}
												className={`flex w-8 flex-col ${kind === "weak" ? "opacity-55" : ""}`}
												aria-label={t("draft.board.pool.mastery", {
													champion: name,
													value: mastery,
												})}
											>
												<Tooltip content={name}>
													<span className="block">
														<ChampionPortrait id={champion} size="ban" />
													</span>
												</Tooltip>
												<LevelBar
													slot="mastery-bar"
													value={mastery}
													fill={levelFill[level]}
													className="mt-1 h-[3px]"
												/>
												<span
													aria-hidden="true"
													data-slot="mastery-value"
													className={`mt-0.5 text-center font-semibold text-[11px] tabular-nums ${levelColor[level]}`}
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
