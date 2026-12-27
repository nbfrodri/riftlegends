import type {
	MatchEvent,
	MatchView,
	PitTimers,
	Side,
} from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import {
	type CSSProperties,
	useId,
	useState,
	useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import { minimapPath, type RiftElement } from "../../shared/rift-elements";
import { useAssetSrc } from "../assets";
import { MapIcon } from "../assets/map-icon";
import { SpellIcon } from "../assets/spell-icon";
import { eventTitle } from "./event-title";
import { eventSecond } from "./fight-phases";
import { eventsBy, fallsOf } from "./map-falls";
import { PitTimer } from "./pit-timer";
import { type DrakesAhead, lastTaken } from "./pit-timers";
import type { PlayMark } from "./play-marks";
import { clockTime } from "./playback";
import { PITS } from "./rift-layout";
import { type PlayFaces, RiftPlays } from "./rift-plays";
import {
	At,
	TeamStructures,
	TintContext,
	TintFilters,
} from "./rift-structures";
import type { TeamNames } from "./scoreboard";
import type { Stolen } from "./steals";
import { TeamLogo } from "./team-logo";
import type { TeamMap } from "./team-map";

type Pit = keyof typeof PITS;
type Views = Record<Side, TeamMap>;
const sides = ["blue", "red"] as const;
const NO_FACES: PlayFaces = new Map();
const NO_FACTS: MatchView["facts"] = [];

const chip = "whitespace-nowrap rounded-sm bg-canvas/85 px-1.5 py-0.5";

/**
 * A pit (#876): the icon of its next objective (#886) sits exactly on the
 * pit's centre; the timer hangs beside it, out of the
 * flow, so they never move the icon. Baron's timer goes right; dragon's timer goes below, clear of blue's mid inner tower
 * on its left and red's bot outer tower on its right.
 */
function PitMark({
	pit,
	timers,
	drakes,
	second,
	names,
	ids,
	stolen,
	last,
}: {
	pit: Pit;
	timers: PitTimers | undefined;
	drakes: DrakesAhead | undefined;
	second: number;
	names: TeamNames;
	ids: TeamNames;
	/** Who just stole this pit's objective, for a short while (#1015). */
	stolen: Side | undefined;
	/** The last event in which something fell here (#2142). */
	last: MatchEvent | undefined;
}) {
	const { t } = useTranslation();
	const baron = pit === "baron";
	const objective = timers ? timers[pit].objective : pit;
	const drake = objective === "dragon" ? drakes?.next : undefined;
	const name = drake
		? t(`draft.match.drake.title.${drake}`)
		: t(`draft.match.pit.name.${objective}`);
	const taken = last
		? t("draft.match.pit.last", {
				play: t("draft.match.playMark", {
					play: eventTitle(last, t),
					team: names[last.side],
					time: clockTime(eventSecond(last)),
				}),
			})
		: t("draft.match.pit.untouched");
	const timer = timers && (
		<PitTimer
			pit={pit}
			timer={timers[pit]}
			second={second}
			drakes={drakes}
			icon={false}
		/>
	);
	// Opposite the timer: left of Baron, above the dragon.
	const steal = stolen && (
		<span
			data-steal
			data-side={stolen}
			className={`${chip} absolute flex items-center gap-1 font-bold text-(--side) ${baron ? "top-1/2 right-[calc(100%+4px)] -translate-y-1/2" : "bottom-[calc(100%+3px)] left-1/2 -translate-x-1/2"}`}
		>
			<SpellIcon spell="smite" size="size-[1.1em]" />
			<TeamLogo
				id={ids[stolen]}
				name={names[stolen]}
				label={t("draft.match.stolenBy", { team: names[stolen] })}
				className="h-[1.6em] w-auto"
			/>
		</span>
	);
	return (
		<At world={PITS[pit]} data-pit={pit}>
			<span className="relative flex">
				<Tooltip heading={name} content={taken}>
					<span
						data-pit-icon={objective}
						role="img"
						aria-label={`${name}. ${taken}`}
						data-side={stolen}
						className={`flex rounded-full [filter:drop-shadow(0_0_2px_rgb(0_0_0/0.9))] ${stolen ? "outline-2 outline-(--side) outline-offset-2" : ""}`}
					>
						<MapIcon kind={objective} drake={drake} size="size-[1.7em]" />
					</span>
				</Tooltip>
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
					</>
				) : (
					timer && (
						<span className="absolute top-[calc(100%+3px)] left-1/2 flex -translate-x-1/2 flex-col items-center gap-0.5">
							<span className={`${chip} flex`}>{timer}</span>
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
				className="stroke-canvas"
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

/**
 * The downloaded minimap (#876), dimmed under the marks: the rift of the soul
 * when there is one (#1310), else the base rift, else the own ground.
 */
function Minimap({
	rift,
	onWidth,
}: {
	rift: RiftElement | undefined;
	/** Its real width in pixels, once it has loaded. */
	onWidth: (width: number) => void;
}) {
	const variant = useAssetSrc("cdragon", minimapPath(rift));
	const base = useAssetSrc("cdragon", minimapPath());
	const [failed, setFailed] = useState<readonly string[]>([]);
	const src = [variant, base].find((s) => s && !failed.includes(s));
	if (!src) return <Ground />;
	return (
		<img
			data-minimap
			src={src}
			alt=""
			aria-hidden="true"
			onError={() => setFailed((list) => [...list, src])}
			onLoad={(event) => onWidth(event.currentTarget.naturalWidth)}
			className="absolute inset-0 size-full opacity-60 saturate-[0.6]"
		/>
	);
}

/** The screen's physical pixels per CSS pixel; it changes with the zoom. */
const subscribeResize = (change: () => void) => {
	window.addEventListener("resize", change);
	return () => window.removeEventListener("resize", change);
};
const useDevicePixelRatio = () =>
	useSyncExternalStore(subscribeResize, () => window.devicePixelRatio || 1);

/**
 * Summoner's Rift with every structure where it stands, in its team's
 * colour, and each pit with its timer and buffs (#876). A square as large as
 * its box allows; the marks scale with it.
 */
export function RiftMap({
	names,
	ids,
	views,
	pits,
	drakes,
	second,
	minute = Number.POSITIVE_INFINITY,
	stolen,
	rift,
	plays = [],
	players = NO_FACES,
	facts = NO_FACTS,
}: {
	names: TeamNames;
	ids: TeamNames;
	views: Views;
	/** When each pit's next objective spawns; absent in older games. */
	pits?: PitTimers | undefined;
	/** The dragon types known by `second` (#913). */
	drakes?: DrakesAhead | undefined;
	second: number;
	/** The minute whose end `views` shows; all of the game by default. */
	minute?: number | undefined;
	/** A steal still marked on its pit (#1015). */
	stolen?: Stolen | undefined;
	/** The elemental rift of the soul, once the rift has turned (#1310). */
	rift?: RiftElement | undefined;
	/** The latest plays, each marked at its spot (#1401). */
	plays?: readonly PlayMark[];
	/** Each player's champion, for the portrait in a play's mark. */
	players?: PlayFaces;
	/** The game's log, for who took each structure and objective (#2142). */
	facts?: MatchView["facts"];
}) {
	const tint = useId().replaceAll(":", "");
	const [width, setWidth] = useState<number>();
	const played = eventsBy(facts, second);
	const dpr = useDevicePixelRatio();
	// Never above the minimap's real pixels (#1310): the panel shows around it.
	const cap = width
		? ({ "--map-cap": `${width / dpr}px` } as CSSProperties)
		: undefined;
	return (
		<div className="grid [container-type:size] size-full min-h-0 place-items-center">
			<div
				data-rift-map
				style={cap}
				className="relative size-[min(100cqw,100cqh,var(--map-cap,100cqw))] text-[clamp(12px,2.6cqmin,20px)] leading-[1.2]"
			>
				<TintFilters id={tint} />
				<Minimap rift={rift} onWidth={setWidth} />
				<TintContext value={tint}>
					{sides.map((side) => (
						<TeamStructures
							key={side}
							side={side}
							names={names}
							view={views[side]}
							falls={fallsOf(played, side, minute)}
						/>
					))}
				</TintContext>
				{(["baron", "dragon"] as const).map((pit) => (
					<PitMark
						key={pit}
						pit={pit}
						timers={pits}
						drakes={drakes}
						second={second}
						names={names}
						ids={ids}
						stolen={stolen?.pit === pit ? stolen.side : undefined}
						last={lastTaken(played, pit)}
					/>
				))}
				<RiftPlays
					plays={plays}
					names={names}
					faces={players}
					second={second}
				/>
			</div>
		</div>
	);
}
