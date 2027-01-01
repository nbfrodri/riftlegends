import type {
	MapSnapshot,
	MatchView,
	Role,
	Side,
} from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../assets/game-role-icon";
import { SpellIcon } from "../assets/spell-icon";
import { StatIcon } from "../assets/stat-icon";
import { UltIcon, useUltimateName } from "../assets/ult-icon";
import { PlayerPortrait } from "../draft/board/player-card";
import { ChampionPortrait } from "../draft/champion-portrait";
import { KdaLine } from "../kda-line";
import { ChampionItems } from "./champion-progress";
import { CooldownSweep } from "./cooldown-sweep";
import { GoldLead, LeadText } from "./face-to-face-gold-lead";
import { nameAlign, playerTracks, statCellAlign } from "./face-to-face-headers";
import type { TeamNames } from "./scoreboard";
import type { SpellTimer, UltTimer } from "./spell-timers";

type Line = MapSnapshot["players"][number];

/** Who plays a lane: the player's handle and their champion. */
export interface LanePlayer {
	handle: string;
	champion: string;
	championName: string;
}

/** Greying in and out on death and respawn; instant with reduced motion (#531). */
const fade =
	"transition-[filter,opacity] duration-200 motion-reduce:transition-none";

/** Lanes whose vision tells the most: their rows show it next to the name (#510). */
const visionRoles = new Set<string>(["jungle", "support"]);

/** The vision score with the scoreboard's eye; screen readers hear it in words. */
function VisionScore({ value }: { value: number }) {
	const { t } = useTranslation();
	return (
		<span className="inline-flex items-center gap-1">
			<StatIcon stat="vision" size={14} />
			{t("draft.match.faceToFace.vision", { value })}
		</span>
	);
}

/** Spanish names these spells in the feminine: «Barrera lista». */
const feminine = new Set<string>(["barrier"]);

/** «4 minutos 30 segundos» and «4:30» for the seconds left on a cooldown. */
function useClock(readyIn: number | undefined) {
	const { t } = useTranslation();
	const minutes = Math.floor((readyIn ?? 0) / 60);
	const seconds = (readyIn ?? 0) % 60;
	return {
		clock: `${minutes}:${String(seconds).padStart(2, "0")}`,
		words: [
			minutes > 0 && t("draft.match.faceToFace.minutes", { count: minutes }),
			seconds > 0 && t("draft.match.faceToFace.seconds", { count: seconds }),
		]
			.filter(Boolean)
			.join(" "),
	};
}

/**
 * One summoner spell: dimmed, with a clock sweep and the seconds left over
 * it while on cooldown (#1496), like a dead player's photo (#531). Screen readers hear its name and state.
 */
function SpellSlot({ spell }: { spell: SpellTimer }) {
	const { t } = useTranslation();
	const name = t(`draft.match.faceToFace.spell.${spell.id}`);
	const cooling = spell.readyIn !== undefined;
	const { clock, words: time } = useClock(spell.readyIn);
	const label = cooling
		? t("draft.match.faceToFace.spellCooldown", { spell: name, time })
		: t("draft.match.faceToFace.spellReady", {
				spell: name,
				...(feminine.has(spell.id) && { context: "female" }),
			});
	// #875: the tooltip says the state too, with the time left in m:ss.
	const state = cooling
		? t("draft.match.faceToFace.spellTooltip.cooldown", { time: clock })
		: t("draft.match.faceToFace.spellTooltip.ready");
	return (
		<Tooltip heading={name} content={state}>
			<span
				data-spell={spell.id}
				role="img"
				aria-label={label}
				className="relative flex rounded-[3px]"
			>
				<span
					data-dim
					className={`flex ${fade} ${cooling ? "grayscale brightness-75" : ""}`}
				>
					<SpellIcon spell={spell.id} size="size-(--spell)" />
				</span>
				<CooldownSweep fraction={spell.fraction} />
				{/* Over the dimmed icon, like the respawn over the photo: it takes no row width (#1202 review). */}
				{cooling && (
					<span
						data-cooldown
						aria-hidden="true"
						className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap font-bold text-[clamp(12px,1.428vh,19.32px)] text-text leading-none tabular-nums [text-shadow:0_0_3px_var(--color-canvas),0_0_2px_var(--color-canvas)]"
					>
						{clock}
					</span>
				)}
			</span>
		</Tooltip>
	);
}

/**
 * The ultimate's state for the tooltips of its badge and the champion's
 * (#1202), under its name from the cache (#1288); without one, «Ultimate».
 */
function useUltState(timer: UltTimer, champion: string) {
	const { t } = useTranslation();
	const { clock } = useClock(timer.readyIn);
	const ult =
		useUltimateName(champion) ?? t("draft.match.faceToFace.ultGeneric");
	return timer.readyIn === undefined
		? t("draft.match.faceToFace.ultTooltip.ready", { ult })
		: t("draft.match.faceToFace.ultTooltip.cooldown", { ult, time: clock });
}

/** The champion's name, then its ultimate and its state when known (#1202). */
function ChampionBadgeTooltip({
	champion,
	championName,
	ult,
	children,
}: {
	champion: string;
	championName: string;
	ult: UltTimer;
	children: ReactElement;
}) {
	return (
		<Tooltip heading={championName} content={useUltState(ult, champion)}>
			{children}
		</Tooltip>
	);
}

/**
 * The champion's ultimate (#1183): a small badge on the photo's lower outer
 * corner beside the champion's badge. A clockwise sweep shows its cooldown.
 * The tooltip and accessible name give the exact time left.
 */
function UltBadge({
	timer,
	champion,
	championName,
	side,
}: {
	timer: UltTimer;
	champion: string;
	championName: string;
	side: Side;
}) {
	const { t } = useTranslation();
	const name = t("draft.match.ultimate.of", { champion: championName });
	const cooling = timer.readyIn !== undefined;
	const { clock, words: time } = useClock(timer.readyIn);
	const label = cooling
		? t("draft.match.faceToFace.spellCooldown", { spell: name, time })
		: t("draft.match.faceToFace.spellReady", {
				spell: name,
				context: "female",
			});
	return (
		<Tooltip heading={championName} content={useUltState(timer, champion)}>
			<span
				data-ult
				data-ready-in={cooling ? clock : undefined}
				role="img"
				aria-label={label}
				className={`absolute bottom-0 z-10 flex size-[calc(var(--photo)*0.44)] translate-y-1/2 overflow-hidden rounded-[3px] border border-line bg-canvas ring-2 ring-panel [&_[role=img]]:border-0 [&_[role=img]]:text-[length:calc(var(--photo)*0.2)] ${side === "blue" ? "left-0" : "right-0"}`}
			>
				<span
					data-dim
					className={`flex ${fade} ${cooling ? "grayscale brightness-75" : ""}`}
				>
					<UltIcon champion={champion} name={championName} size="size-full" />
				</span>
				<CooldownSweep fraction={timer.fraction} />
			</span>
		</Tooltip>
	);
}

/**
 * Photo, champion portrait, the two spells (#374), and the name block, in fixed tracks with the
 * pictures on the outer edge: a long name is cut, it never moves them (#433).
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
function Player({
	line,
	player,
	role,
	side,
	vision,
	showVision,
	respawnIn,
	respawnFraction,
	spells,
	ult,
}: {
	line: Line;
	/** The two summoner spells and their cooldowns; unknown in older logs (#374). */
	spells: readonly SpellTimer[] | undefined;
	/** The ultimate and its cooldown; unknown in older logs (#1183). */
	ult: UltTimer | undefined;
	player: LanePlayer | undefined;
	/** The lane, which picks the real items drawn (plan 46). */
	role: Role;
	side: Side;
	/** Seconds until the player respawns; undefined while alive or unknown (#531). */
	respawnIn: number | undefined;
	/** The share of the death still to wait, for the clock sweep (#1496). */
	respawnFraction: number | undefined;
	/** The final vision score; unknown while the game plays. */
	vision: number | undefined;
	/** Show it in the row too, not only in the tooltip. */
	showVision: boolean;
}) {
	const { t } = useTranslation();
	const inRow = showVision && vision !== undefined;
	const dead = respawnIn !== undefined;
	const dim = `${fade} ${dead ? "grayscale opacity-40 brightness-50" : ""}`;
	// The champion badge greys without fading: see-through it looked odd (04-12).
	const greyed = `${fade} ${dead ? "grayscale brightness-75" : ""}`;
	const parts = player && [
		<span
			key="photo"
			data-part="photo"
			className={`relative row-start-1 flex ${side === "blue" ? "col-start-1 justify-start" : "col-start-3 justify-end"}`}
		>
			<span data-dim className={`flex ${dim}`}>
				<PlayerPortrait
					id={line.player}
					handle={player.handle}
					size="size-(--photo)"
				/>
			</span>
			<CooldownSweep
				fraction={dead ? respawnFraction : undefined}
				shade="bg-text/30"
			/>
			{ult && (
				<UltBadge
					timer={ult}
					champion={player.champion}
					championName={player.championName}
					side={side}
				/>
			)}
			{/* Centred on the darkened photo: plain text, readable on it (#1086). */}
			{dead && (
				<span
					data-respawn
					aria-hidden="true"
					className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-center font-bold text-(length:--respawn-size) text-text leading-none tabular-nums"
				>
					{respawnIn}
				</span>
			)}
		</span>,
		// A small champion badge on the photo's lower inner corner, hanging below it: face and countdown stay clear (#450, #502, #1086).
		ult ? (
			<ChampionBadgeTooltip
				key="champion"
				champion={player.champion}
				championName={player.championName}
				ult={ult}
			>
				<span
					data-part="champion"
					data-dim
					className={`relative z-10 flex translate-y-[calc(var(--photo)*0.48)] self-center ring-2 ring-panel [&_[role=img]]:size-[calc(var(--photo)*0.44)] [&_[role=img]]:text-[length:calc(var(--photo)*0.19)] row-start-1 ${side === "blue" ? "col-start-1 ml-[calc(var(--photo)*0.56)] justify-self-start" : "col-start-3 mr-[calc(var(--photo)*0.56)] justify-self-end"} ${greyed}`}
				>
					<ChampionPortrait
						id={player.champion}
						label={player.championName}
						size="compact"
					/>
				</span>
			</ChampionBadgeTooltip>
		) : (
			<Tooltip key="champion" content={player.championName}>
				<span
					data-part="champion"
					data-dim
					className={`relative z-10 flex translate-y-[calc(var(--photo)*0.48)] self-center ring-2 ring-panel [&_[role=img]]:size-[calc(var(--photo)*0.44)] [&_[role=img]]:text-[length:calc(var(--photo)*0.19)] row-start-1 ${side === "blue" ? "col-start-1 ml-[calc(var(--photo)*0.56)] justify-self-start" : "col-start-3 mr-[calc(var(--photo)*0.56)] justify-self-end"} ${greyed}`}
				>
					<ChampionPortrait
						id={player.champion}
						label={player.championName}
						size="compact"
					/>
				</span>
			</Tooltip>
		),
		// Stacked like the client's scoreboard; the track is there even without data.
		<span
			key="spells"
			data-part="spells"
			className={`col-start-2 row-start-1 flex flex-col items-center gap-0.5 ${side === "blue" ? "ml-px" : "mr-px"}`}
		>
			{spells?.map((spell) => (
				<SpellSlot key={spell.id} spell={spell} />
			))}
		</span>,
		<Tooltip
			key="name"
			heading={player.handle}
			content={player.championName}
			extra={vision === undefined ? undefined : <VisionScore value={vision} />}
		>
			<span
				data-part="name"
				className={`${nameAlign[side]} px-2${line.items === undefined ? "" : " leading-none"}`}
			>
				<span className="inline-block max-w-full truncate text-left align-top font-bold text-(--side) text-[clamp(15px,1.05vw,23px)]">
					{player.handle}
				</span>
				{/* The champion is named by its badge and the tooltip, not again here (#1202 review); the vision score has its own line (#1086). */}
				{inRow && (
					<span
						data-vision
						aria-hidden="true"
						className="flex items-center justify-center gap-0.5 text-[clamp(12px,0.8vw,17px)] font-bold text-text tabular-nums"
					>
						<StatIcon stat="vision" size={12} />
						{vision}
					</span>
				)}
				{inRow && (
					<span className="sr-only">
						{t("draft.match.faceToFace.vision", { value: vision })}
					</span>
				)}
				{line.items !== undefined && (
					// With the level column the name track is about 85 px at 1280x720: the six slots shrink to fit it (#1202).
					<span className="mt-1 flex justify-center [--item-gap:1px] [--item-slot:clamp(12px,1.15vw,16px)]">
						<ChampionItems
							items={line.items}
							champion={player.champion}
							role={role}
						/>
					</span>
				)}
				{dead && (
					<span className="sr-only">
						{t("draft.match.faceToFace.respawn", { count: respawnIn })}
					</span>
				)}
			</span>
		</Tooltip>,
	];
	return (
		<td data-side={side} className="px-0!">
			{parts && (
				<span
					data-lane-player
					data-dead={dead || undefined}
					className={playerTracks[side]}
				>
					{side === "blue" ? parts : parts.reverse()}
				</span>
			)}
		</td>
	);
}

/**
 * A body number: the font size also sets the column width.
 */
function Figure({
	bold = false,
	tight = false,
	children,
}: {
	bold?: boolean;
	/** Without side padding: the level's two digits fill their narrow column (#1202). */
	tight?: boolean;
	children: ReactNode;
}) {
	return (
		<td
			className={`${statCellAlign} text-(length:--stat-size) text-text ${bold ? "font-bold" : ""} ${tight ? "px-0!" : ""}`}
		>
			<span className="flex justify-center whitespace-nowrap">{children}</span>
		</td>
	);
}

/** The champion's level, in its own column beside K/D/A (#1202); empty in older logs. */
function Level({ line }: { line: Line }) {
	return <Figure tight>{line.level}</Figure>;
}

function Kda({ line }: { line: Line }) {
	return (
		<Figure bold>
			<KdaLine line={line} />
		</Figure>
	);
}

/** The Farming of both junglers and what it is worth to blue's pace, per 10,000. */
export type JungleFarm = NonNullable<
	Extract<MatchView["facts"][number], { type: "match.started" }>["jungle"]
>;

/** CS; a jungler's, with why he farms faster when his Farming is higher (#2247). */
function Cs({
	line,
	side,
	jungle,
}: {
	line: Line;
	side: Side;
	/** Only in the jungle's row, and unknown in older logs. */
	jungle: JungleFarm | undefined;
}) {
	const { t, i18n } = useTranslation();
	const edge = (jungle?.edge ?? 0) * (side === "blue" ? 1 : -1);
	if (!jungle || edge <= 0) return <Figure>{line.cs}</Figure>;
	const cause = t("draft.match.faceToFace.farmsFaster", {
		own: jungle.farming[side],
		rival: jungle.farming[side === "blue" ? "red" : "blue"],
		percent: new Intl.NumberFormat(i18n.language, {
			maximumFractionDigits: 1,
		}).format(edge / 100),
	});
	return (
		<Figure>
			<Tooltip content={cause}>
				<span>
					<span>{line.cs}</span>
					<span className="sr-only">{cause}</span>
				</span>
			</Tooltip>
		</Figure>
	);
}

export function FaceToFaceRow({
	role,
	blue,
	red,
	lineup,
	vision,
	down,
	downFraction,
	spells,
	ults,
	jungle,
	names,
	scale,
	format,
	showLevel,
}: {
	role: Role;
	blue: Line;
	red: Line;
	lineup: ReadonlyMap<string, LanePlayer>;
	vision: ReadonlyMap<string, number> | undefined;
	/** The share of each death still to wait (#1496). */
	downFraction: ReadonlyMap<string, number> | undefined;
	/** Seconds until each dead player respawns (#531). */
	down: ReadonlyMap<string, number> | undefined;
	/** Each player's two summoner spells (#374). */
	spells: ReadonlyMap<string, readonly SpellTimer[]> | undefined;
	/** Each player's ultimate (#1183). */
	ults: ReadonlyMap<string, UltTimer> | undefined;
	/** Why one jungler farms faster (#2247). */
	jungle: JungleFarm | undefined;
	names: TeamNames;
	scale: number;
	format: Intl.NumberFormat;
	/** Some player has a level: older logs have none, and no column (#1202). */
	showLevel: boolean;
}) {
	const { t } = useTranslation();
	const farm = role === "jungle" ? jungle : undefined;
	return (
		// Rows share the table's height, which fills the panel (#502, #876).
		<tr className="[&>*]:py-0.5!">
			<Player
				line={blue}
				player={lineup.get(blue.player)}
				role={role}
				side="blue"
				vision={vision?.get(blue.player)}
				showVision={visionRoles.has(role)}
				respawnIn={down?.get(blue.player)}
				respawnFraction={downFraction?.get(blue.player)}
				spells={spells?.get(blue.player)}
				ult={ults?.get(blue.player)}
			/>
			{showLevel && <Level line={blue} />}
			<Kda line={blue} />
			<Cs line={blue} side="blue" jungle={farm} />
			<Figure>{format.format(blue.gold)}</Figure>
			<th scope="row">
				<span className="flex flex-col items-center gap-1.5">
					<span className="inline-flex items-center gap-1.5">
						<GameRoleIcon role={role} size={16} />
						{t(`draft.roles.role.${role}`)}
					</span>
					<GoldLead blue={blue} red={red} scale={scale} />
					<LeadText blue={blue} red={red} names={names} />
				</span>
			</th>
			<Figure>{format.format(red.gold)}</Figure>
			<Cs line={red} side="red" jungle={farm} />
			<Kda line={red} />
			{showLevel && <Level line={red} />}
			<Player
				line={red}
				player={lineup.get(red.player)}
				role={role}
				side="red"
				vision={vision?.get(red.player)}
				showVision={visionRoles.has(role)}
				respawnIn={down?.get(red.player)}
				respawnFraction={downFraction?.get(red.player)}
				spells={spells?.get(red.player)}
				ult={ults?.get(red.player)}
			/>
		</tr>
	);
}
