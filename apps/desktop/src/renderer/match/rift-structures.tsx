import type { MatchEvent, Side } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { createContext, type ReactNode, use, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAssetSrc } from "../assets";
import { MapIcon } from "../assets/map-icon";
import { eventSecond } from "./fight-phases";
import type { Falls } from "./map-falls";
import { clockTime } from "./playback";
import { type Lane, mapPoint, STRUCTURES, type World } from "./rift-layout";
import type { TeamNames } from "./scoreboard";
import type { TeamMap } from "./team-map";

type Structure = "tower" | "inhibitor" | "nexus";

/** Something placed on the minimap, centred on its world position. */
export function At({
	world,
	children,
	...data
}: {
	world: World;
	children: ReactNode;
	"data-pit"?: string;
}) {
	const { left, top } = mapPoint(world);
	return (
		<div
			data-at
			{...data}
			className="absolute flex -translate-x-1/2 -translate-y-1/2"
			style={{ left: `${left}%`, top: `${top}%` }}
		>
			{children}
		</div>
	);
}

/** The id prefix of the tint filters, one set per map. */
export const TintContext = createContext("tint");

/**
 * SVG filters that tint an official icon with its own shading: a grey copy,
 * brightened, multiplied by a flood of the colour clipped to the icon's
 * shape. No box around it, and no CSS mask (the asset scheme gives no CORS).
 */
export function TintFilters({ id }: { id: string }) {
	const filter = (name: string, color: string) => (
		<filter id={`${id}-${name}`} colorInterpolationFilters="sRGB">
			<feColorMatrix
				in="SourceGraphic"
				type="saturate"
				values="0"
				result="grey"
			/>
			<feComponentTransfer in="grey" result="light">
				<feFuncR type="linear" slope="1.5" intercept="0.15" />
				<feFuncG type="linear" slope="1.5" intercept="0.15" />
				<feFuncB type="linear" slope="1.5" intercept="0.15" />
			</feComponentTransfer>
			<feFlood style={{ floodColor: color }} result="flood" />
			<feComposite in="flood" in2="SourceAlpha" operator="in" result="tint" />
			<feBlend in="light" in2="tint" mode="multiply" />
		</filter>
	);
	return (
		<svg aria-hidden="true" className="absolute size-0">
			<defs>
				{filter("blue", "var(--color-side-blue)")}
				{filter("red", "var(--color-side-red)")}
				{filter("down", "var(--color-muted)")}
			</defs>
		</svg>
	);
}

const sizes: Record<Structure, string> = {
	tower: "size-[1.4em]",
	inhibitor: "size-[1.2em]",
	nexus: "size-[1.5em]",
};

/** The official icon tinted in the side colour, or grey and struck once down. */
function StructureMark({
	side,
	kind,
	standing,
	label,
	heading,
	fell,
	small = false,
}: {
	side: Side;
	kind: Structure;
	standing: boolean;
	label: string;
	heading: string;
	/** Who took it and when, once it is down. */
	fell?: string | undefined;
	small?: boolean;
}) {
	const src = useAssetSrc("cdragon", `objectives/${kind}.png`);
	const [failed, setFailed] = useState<string>();
	const tint = use(TintContext);
	const size = small ? sizes.inhibitor : sizes[kind];
	const said = fell && !standing ? `${label} ${fell}` : label;
	const icon =
		src && src !== failed ? (
			<svg viewBox="0 0 64 64" aria-hidden="true" className={`block ${size}`}>
				<image
					href={src}
					width="64"
					height="64"
					filter={`url(#${tint}-${standing ? side : "down"})`}
					onError={() => setFailed(src)}
				/>
			</svg>
		) : (
			<span className={standing ? "text-(--side)" : "text-muted"}>
				<MapIcon kind={standing ? kind : `${kind}Down`} size={size} />
			</span>
		);
	return (
		<Tooltip heading={heading} content={said}>
			<span
				role="img"
				aria-label={said}
				data-down={!standing}
				// A dark halo that follows the icon keeps it readable on the map.
				className={`relative inline-flex [filter:drop-shadow(0_0_1px_rgb(0_0_0/0.95))_drop-shadow(0_0_2px_rgb(0_0_0/0.7))] ${standing ? "" : "after:absolute after:-inset-x-[2px] after:top-1/2 after:h-[2px] after:-rotate-45 after:rounded-full after:bg-muted"}`}
			>
				{icon}
			</span>
		</Tooltip>
	);
}

/** The time left until a structure is back, beside it where it hides nothing. */
function RespawnTime({ seconds, spot }: { seconds: number; spot: string }) {
	const { t } = useTranslation();
	return (
		<small
			className={`absolute whitespace-nowrap rounded-sm bg-canvas/85 px-1 text-[0.85em] leading-[1.25] tabular-nums ${spot}`}
		>
			<span className="sr-only">{t("draft.match.backIn")} </span>
			<span>{clockTime(seconds)}</span>
		</small>
	);
}

const left = "right-[calc(100%+4px)] top-1/2 -translate-y-1/2";
const right = "left-[calc(100%+4px)] top-1/2 -translate-y-1/2";
const above = "bottom-[calc(100%+3px)] left-1/2 -translate-x-1/2";
const below = "top-[calc(100%+3px)] left-1/2 -translate-x-1/2";
/** Where each inhibitor's time sits: away from its lane's towers. */
const inhibitorTime: Record<Side, Record<Lane, string>> = {
	blue: { top: right, mid: below, bot: below },
	red: { top: above, mid: above, bot: left },
};
/** The two towers run left to right in both bases. */
const nexusTowerTime = [left, right];

/** One team's towers, inhibitors and nexus where they stand, lane by lane. */
export function TeamStructures({
	side,
	names,
	view,
	falls,
}: {
	side: Side;
	names: TeamNames;
	view: TeamMap;
	/** Who took each of its structures (#2142). */
	falls: Falls;
}) {
	const { t } = useTranslation();
	const spots = STRUCTURES[side];
	const state = (kind: Structure, standing: boolean) =>
		t(`draft.match.${kind}${standing ? "" : "Down"}`);
	const nexusName = t("draft.match.kind.nexus");
	const takenBy = (event: MatchEvent | undefined) =>
		event &&
		t("draft.match.takenBy", {
			team: names[event.side],
			time: clockTime(eventSecond(event)),
		});
	const nexusTowersDown = view.nexus.towers.filter((t) => !t.standing).length;
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls, not map marks.
		<div
			role="group"
			aria-label={t("draft.match.teamStructures", { team: names[side] })}
			data-side={side}
			className="contents"
		>
			{view.lanes.map(({ lane, towers, inhibitor }) => {
				const laneName = t(`draft.match.zone.lane-${lane}`);
				return (
					// biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls, not map marks.
					<div
						key={lane}
						role="group"
						aria-label={laneName}
						className="contents"
					>
						{towers.map(({ tier, standing }, index) => (
							<At key={tier} world={spots.lanes[lane].towers[index] ?? [0, 0]}>
								<StructureMark
									side={side}
									kind="tower"
									standing={standing}
									heading={`${laneName}, ${t(`draft.match.column.${tier}`).toLowerCase()}`}
									label={state("tower", standing)}
									fell={takenBy(falls.tower(lane, index + 1))}
									small={tier === "base"}
								/>
							</At>
						))}
						<At world={spots.lanes[lane].inhibitor}>
							<span className="relative flex">
								<StructureMark
									side={side}
									kind="inhibitor"
									standing={inhibitor.standing}
									heading={laneName}
									label={state("inhibitor", inhibitor.standing)}
									fell={takenBy(falls.inhibitor(lane))}
								/>
								{inhibitor.respawnIn !== null && (
									<RespawnTime
										seconds={inhibitor.respawnIn}
										spot={inhibitorTime[side][lane]}
									/>
								)}
							</span>
						</At>
					</div>
				);
			})}
			{/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls, not map marks. */}
			<div role="group" aria-label={nexusName} className="contents">
				{view.nexus.towers.map(({ standing, respawnIn }, index) => (
					<At
						// biome-ignore lint/suspicious/noArrayIndexKey: the two nexus towers are fixed slots.
						key={index}
						world={spots.nexusTowers[index] ?? [0, 0]}
					>
						<span className="relative flex">
							<StructureMark
								side={side}
								kind="tower"
								standing={standing}
								heading={nexusName}
								label={state("tower", standing)}
								fell={takenBy(falls.nexusTower(index, nexusTowersDown))}
								small
							/>
							{respawnIn !== null && (
								<RespawnTime
									seconds={respawnIn}
									spot={nexusTowerTime[index] ?? left}
								/>
							)}
						</span>
					</At>
				))}
				<At world={spots.nexus}>
					<StructureMark
						side={side}
						kind="nexus"
						standing={view.nexus.standing}
						heading={nexusName}
						label={state("nexus", view.nexus.standing)}
						fell={takenBy(falls.nexus())}
					/>
				</At>
			</div>
		</div>
	);
}
