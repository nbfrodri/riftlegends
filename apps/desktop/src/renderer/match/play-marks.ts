import type { MatchEvent, MatchView, Side } from "@rift-legends/contracts";
import type { MatchSpeed } from "../settings/match-speed";
import { namedKind } from "./event-title";
import { eventSecond } from "./fight-phases";
import { gameSecondsPerSample } from "./playback";
import {
	type Lane,
	mapPoint,
	PITS,
	STRUCTURES,
	type World,
} from "./rift-layout";

// Plan 45, V22 (#1401): the plays added by plan 45 are marked on the minimap
// where they happened, for a short while after their second.

/** Game seconds the map keeps a play marked. */
const PLAY_MARK_SECONDS = 30;
/** The last seconds of a mark, in which it fades out. */
const FADE_SECONDS = 10;

/**
 * How long a mark lives at `speed`: 30 game seconds, or two samples of the
 * clock where that is longer (×16 moves 48 seconds a sample), so every play is
 * seen whole at least once.
 */
export const markSeconds = (speed: MatchSpeed) =>
	Math.max(PLAY_MARK_SECONDS, 2 * gameSecondsPerSample(speed));

/** How visible a mark that goes at `until` is at `second`: whole, then fading. */
export const playOpacity = (until: number, second: number) =>
	Math.min(1, Math.max(0, (until - second) / FADE_SECONDS));

/** A play with its own mark, by the name it is told by. */
export type PlayName =
	| "kill"
	| "nexusDefence"
	| "plates"
	| "siege"
	| "dive"
	| "diveDenied"
	| "invade"
	| "roam";

const PLAY_NAMES: ReadonlySet<string> = new Set<PlayName>([
	"kill",
	"nexusDefence",
	"plates",
	"siege",
	"dive",
	"diveDenied",
	"invade",
	"roam",
]);

export const isPlayName = (kind: string): kind is PlayName =>
	PLAY_NAMES.has(kind);

type Kill = MatchEvent["kills"][number];
type SideOf = (player: string) => Side | undefined;

export interface PlayMark {
	kind: PlayName;
	/** The side that won the play. */
	side: Side;
	/** Second of the game it happened at. */
	at: number;
	/** Second of the game its mark goes. */
	until: number;
	world: World;
	/** Where the mark sits beside `world`, in em: x right, y down. */
	offset: Offset;
	/** Plates the winner took. */
	plates: number;
	/** Who died in a kill, a dive or an invade, for their portrait. */
	victim?: string | undefined;
	/** The death its tooltip tells and how many more there were (#2142). */
	deaths?: { told: Kill; more: number } | undefined;
}

/** Plays whose mark shows the one who died. */
const WITH_VICTIM: ReadonlySet<PlayName> = new Set<PlayName>([
	"kill",
	"nexusDefence",
	"dive",
	"diveDenied",
	"invade",
]);

export const showsVictim = (kind: PlayName) => WITH_VICTIM.has(kind);

/**
 * Where a play with no tower of its own is drawn in each zone: a lane at its
 * bend or centre, a jungle quarter at its buff camp, a pit or a base at its
 * centre (read off the minimap, game coordinates of `rift-layout`).
 */
export const ZONE_POINTS: Readonly<Record<MatchEvent["zone"], World>> = {
	"lane-top": [1700, 13200],
	"lane-mid": [7400, 7450],
	"lane-bot": [13100, 1800],
	"jungle-blue-top": [3800, 7900],
	"jungle-blue-bot": [7700, 3900],
	"jungle-red-top": [7100, 10900],
	"jungle-red-bot": [10900, 6900],
	"dragon-pit": PITS.dragon,
	"baron-pit": PITS.baron,
	"base-blue": STRUCTURES.blue.nexus,
	"base-red": STRUCTURES.red.nexus,
};

/** A mark's place beside its spot, in em of the map's text: x right, y down. */
export type Offset = readonly [x: number, y: number];

const DIAGONAL = 1.66;
const ALONG = 2.2;
const PIT = 2.5;

/** Towards the map centre, the default: clear of the spot's own icon. */
export function markOffset(world: World): Offset {
	const { left, top } = mapPoint(world);
	return [left < 50 ? DIAGONAL : -DIAGONAL, top < 50 ? DIAGONAL : -DIAGONAL];
}

// Checked over the real minimap (#1401): where the way to the centre falls on
// a wall or on another spot's mark, the mark goes along the lane or the path
// instead.
/** The side lanes' outer and inner towers, by side, lane and tier. */
const TOWER_OFFSETS: Readonly<
	Record<Side, Partial<Record<Lane, readonly Offset[]>>>
> = {
	blue: {
		top: [
			[0, ALONG],
			[0, -ALONG],
		],
		bot: [
			[-ALONG, 0],
			[-ALONG, 0],
		],
	},
	red: {
		top: [
			[ALONG, 0],
			[ALONG, 0],
			[0, ALONG],
		],
		bot: [
			[0, -ALONG],
			[0, ALONG],
		],
	},
};
const ZONE_OFFSETS: Partial<Record<MatchEvent["zone"], Offset>> = {
	"lane-mid": [-DIAGONAL, -DIAGONAL],
	"jungle-blue-top": [ALONG, 0],
	"jungle-red-bot": [-ALONG, 0],
	"dragon-pit": [0, -PIT],
	"baron-pit": [0, PIT],
	"base-blue": [ALONG, 0],
	"base-red": [0, ALONG],
};

const LANES: Partial<Record<MatchEvent["zone"], Lane>> = {
	"lane-top": "top",
	"lane-mid": "mid",
	"lane-bot": "bot",
};

const other = (side: Side): Side => (side === "blue" ? "red" : "blue");

interface Spot {
	world: World;
	offset: Offset;
}

/** The tower a siege or a dive went at: the one of the side that did not start it. */
function towerOf(event: MatchEvent): Spot | undefined {
	if (event.kind !== "siege" && event.kind !== "dive") return undefined;
	if (event.tier === undefined) return undefined;
	const side = other(event.initiator ?? event.side);
	const base = STRUCTURES[side];
	if (event.tier === 4) {
		const [world] = base.nexusTowers;
		return { world, offset: markOffset(world) };
	}
	const lane = LANES[event.zone];
	const world = lane && base.lanes[lane].towers[event.tier - 1];
	if (!lane || !world) return undefined;
	const offset = TOWER_OFFSETS[side][lane]?.[event.tier - 1];
	return { world, offset: offset ?? markOffset(world) };
}

/** Where a play with no tower of its own is drawn: its zone's point. */
function zoneOf(event: MatchEvent): Spot {
	const world = ZONE_POINTS[event.zone];
	return { world, offset: ZONE_OFFSETS[event.zone] ?? markOffset(world) };
}

/** The first death on the side that lost the play, if their side is known. */
function lossOf(event: MatchEvent, sideOf: SideOf): Kill | undefined {
	const loser = other(event.side);
	return event.kills.find(({ victim }) => sideOf(victim) === loser);
}

/** The loser's first death, or the first of all, and how many more there were. */
function deathsOf(event: MatchEvent, sideOf: SideOf): PlayMark["deaths"] {
	const told = lossOf(event, sideOf) ?? event.kills[0];
	return told && { told, more: event.kills.length - 1 };
}

interface MarkOptions {
	/** A player's side, to tell the one who lost the play from a traded winner. */
	sideOf: SideOf;
	/** How long a mark lives, in game seconds (`markSeconds`). */
	seconds: number;
}

/** The plays still marked on the map at `second`, newest first, one per spot. */
export function playsAt(
	facts: MatchView["facts"],
	second: number,
	{ sideOf, seconds }: MarkOptions,
): PlayMark[] {
	const marks = new Map<string, PlayMark>();
	for (const event of facts) {
		if (event.type !== "match.event") continue;
		const kind = namedKind(event);
		if (!isPlayName(kind)) continue;
		const at = eventSecond(event);
		if (at > second || second - at >= seconds) continue;
		const { world, offset } = towerOf(event) ?? zoneOf(event);
		const spot = world.join();
		const kept = marks.get(spot);
		if (kept && kept.at > at) continue;
		marks.set(spot, {
			kind,
			side: event.side,
			at,
			until: at + seconds,
			world,
			offset,
			plates: event.plates?.[event.side] ?? 0,
			victim: showsVictim(kind) ? lossOf(event, sideOf)?.victim : undefined,
			deaths: deathsOf(event, sideOf),
		});
	}
	return [...marks.values()].sort((a, b) => b.at - a.at);
}
