import type { PitTimers, Side } from "@rift-legends/contracts";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAssetSrc } from "../assets";
import { MapIcon } from "../assets/map-icon";
import { SpellIcon } from "../assets/spell-icon";
import { PitTimer } from "./pit-timer";
import { clockTime } from "./playback";
import { PITS } from "./rift-layout";
import {
	At,
	TeamStructures,
	TintContext,
	TintFilters,
} from "./rift-structures";
import type { TeamNames } from "./scoreboard";
import type { Stolen } from "./steals";
import type { TeamMap } from "./team-map";

type Pit = keyof typeof PITS;
type Views = Record<Side, TeamMap>;
interface Effect {
	side: Side;
	kind: "baron" | "herald" | "elder" | "soul";
	/** Seconds left; the dragon soul lasts the whole game. */
	time: number | null;
}

const sides = ["blue", "red"] as const;
/** The buffs each pit gives; the dragon soul comes from the dragon pit too. */
const buffsOf: Record<Pit, readonly Effect["kind"][]> = {
	baron: ["herald", "baron"],
	dragon: ["elder"],
};
function effectsAt(pit: Pit, views: Views): Effect[] {
	const buffs = sides.flatMap((side) =>
		views[side].effects
			.filter(({ kind }) => buffsOf[pit].includes(kind))
			.map(({ kind, remaining }) => ({ side, kind, time: remaining })),
	);
	if (pit !== "dragon") return buffs;
	return [
		...buffs,
		...sides
			.filter((side) => views[side].objectives.soul)
			.map((side) => ({ side, kind: "soul" as const, time: null })),
	];
}

const chip = "whitespace-nowrap rounded-sm bg-bg/85 px-1.5 py-0.5";

/**
 * A pit (#876): the icon of its next objective (#886) sits exactly on the
 * pit's centre; the timer and the buffs it gave hang beside it, out of the
 * flow, so they never move the icon. Baron's timer goes right and its buffs
 * above; dragon's timer and buffs go below, clear of blue's mid inner tower
 * on its left and red's bot outer tower on its right.
 */
function PitMark({
	pit,
	views,
	timers,
	second,
	names,
	stolen,
}: {
	pit: Pit;
	views: Views;
	timers: PitTimers | undefined;
	second: number;
	names: TeamNames;
	/** Who just stole this pit's objective, for a short while (#1015). */
	stolen: Side | undefined;
}) {
	const { t } = useTranslation();
	const effects = effectsAt(pit, views);
	const baron = pit === "baron";
	const objective = timers ? timers[pit].objective : pit;
	const timer = timers && (
		<PitTimer pit={pit} timer={timers[pit]} second={second} icon={false} />
	);
	const list = effects.length > 0 && (
		<ul
			aria-label={t("draft.match.effects")}
			className="flex flex-col items-center gap-0.5"
		>
			{effects.map(({ side, kind, time }) => (
				<li
					key={`${side}-${kind}`}
					data-side={side}
					aria-label={
						kind === "soul"
							? undefined
							: t("draft.match.buffOf", {
									name: t(`draft.match.kind.${kind}`),
								})
					}
					className={`${chip} flex items-center gap-1 font-bold text-(--side)`}
				>
					<MapIcon
						kind={kind === "soul" ? "dragon" : kind}
						size="size-[1.1em]"
					/>
					{kind === "soul"
						? t("draft.match.soul")
						: t("draft.match.buff")}
					{time !== null && " "}
					{time !== null && (
						<span className="font-normal text-text tabular-nums">
							{clockTime(time)}
						</span>
					)}
				</li>
			))}
		</ul>
	);
	// Opposite the timer: left of Baron, above the dragon.
	const steal = stolen && (
		<span
			data-steal
			data-side={stolen}
			className={`${chip} absolute flex items-center gap-1 font-bold text-(--side) ${baron ? "top-1/2 right-[calc(100%+4px)] -translate-y-1/2" : "bottom-[calc(100%+3px)] left-1/2 -translate-x-1/2"}`}
		>
			<SpellIcon spell="smite" size="size-[1.1em]" />
			{t("draft.match.stolenBy", { team: names[stolen] })}
		</span>
	);
	return (
		<At world={PITS[pit]} data-pit={pit}>
			<span className="relative flex">
				<span
					data-pit-icon={objective}
					aria-hidden="true"
					data-side={stolen}
					className={`flex rounded-full [filter:drop-shadow(0_0_2px_rgb(0_0_0/0.9))] ${stolen ? "outline-2 outline-(--side) outline-offset-2" : ""}`}
				>
					<MapIcon kind={objective} size="size-[1.7em]" />
				</span>
				{steal}
				{baron ? (
					<>
						{timer && (
							<span
								className={`${chip} absolute top-1/2 left-[calc(100%+4px)] flex -translate-y-1/2`}
							>
								{timer}
							</span>
						)}
						{list && (
							<span className="absolute bottom-[calc(100%+3px)] left-1/2 flex -translate-x-1/2">
								{list}
							</span>
						)}
					</>
				) : (
					(timer || list) && (
						<span className="absolute top-[calc(100%+3px)] left-1/2 flex -translate-x-1/2 flex-col items-center gap-0.5">
							{timer && <span className={`${chip} flex`}>{timer}</span>}
							{list}
						</span>
					)
				)}
			</span>
		</At>
	);
}

/** River, lanes and both bases in the panel's own greys, without the minimap. */
function Ground() {
	return (
		<svg
			data-ground
			viewBox="0 0 100 100"
			className="absolute inset-0 size-full"
			aria-hidden="true"
		>
			<rect width="100" height="100" rx="3" className="fill-surface" />
			<path
				d="M0 0L100 100"
				className="stroke-bg"
				strokeWidth="11"
				strokeLinecap="round"
				opacity="0.55"
			/>
			<g
				className="fill-none stroke-line"
				strokeWidth="3.2"
				strokeLinecap="round"
				strokeLinejoin="round"
			>
				<path d="M8 82V12Q8 8 12 8H82" />
				<path d="M18 82L82 18" />
				<path d="M18 92H88Q92 92 92 88V18" />
			</g>
			<path
				d="M0 74A26 26 0 0 1 26 100H0Z"
				className="fill-side-blue"
				opacity="0.12"
			/>
			<path
				d="M100 26A26 26 0 0 1 74 0H100Z"
				className="fill-side-red"
				opacity="0.12"
			/>
		</svg>
	);
}

/** The downloaded minimap (#876), dimmed under the marks; the own ground without it. */
function Minimap() {
	const src = useAssetSrc("cdragon", "map/summoners-rift.png");
	const [failed, setFailed] = useState<string>();
	if (!src || src === failed) return <Ground />;
	return (
		<img
			data-minimap
			src={src}
			alt=""
			aria-hidden="true"
			onError={() => setFailed(src)}
			className="absolute inset-0 size-full opacity-60 saturate-[0.6]"
		/>
	);
}

/**
 * Summoner's Rift with every structure where it stands, in its team's
 * colour, and each pit with its timer and buffs (#876). A square as large as
 * its box allows; the marks scale with it.
 */
export function RiftMap({
	names,
	views,
	pits,
	second,
	stolen,
}: {
	names: TeamNames;
	views: Views;
	/** When each pit's next objective spawns; absent in older games. */
	pits?: PitTimers | undefined;
	second: number;
	/** A steal still marked on its pit (#1015). */
	stolen?: Stolen | undefined;
}) {
	const tint = useId().replaceAll(":", "");
	return (
		<div className="grid [container-type:size] size-full min-h-0 place-items-center">
			<div
				data-rift-map
				className="relative size-[min(100cqw,100cqh)] text-[clamp(12px,2.6cqmin,20px)] leading-[1.2]"
			>
				<TintFilters id={tint} />
				<Minimap />
				<TintContext value={tint}>
					{sides.map((side) => (
						<TeamStructures
							key={side}
							side={side}
							name={names[side]}
							view={views[side]}
						/>
					))}
				</TintContext>
				{(["baron", "dragon"] as const).map((pit) => (
					<PitMark
						key={pit}
						pit={pit}
						views={views}
						timers={pits}
						second={second}
						names={names}
						stolen={stolen?.pit === pit ? stolen.side : undefined}
					/>
				))}
			</div>
		</div>
	);
}
