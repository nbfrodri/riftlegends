import type { MatchEvent, MatchView, Side } from "@rift-legends/contracts";
import { namedKind } from "./event-title";
import { eventSecond } from "./fight-phases";
import { type Lane, PITS, STRUCTURES, type World } from "./rift-layout";

// Plan 45, V22 (#1401): the plays added by plan 45 are marked on the minimap
// where they happened, for a short while after their second.

/** Game seconds the map keeps a play marked. */
const PLAY_MARK_SECONDS = 30;
/** The last seconds of a mark, in which it fades out. */
const FADE_SECONDS = 10;

/** How visible a mark of a play at `at` is at `second`: whole, then fading. */
export const playOpacity = (at: number, second: number) =>
	Math.min(1, Math.max(0, (at + PLAY_MARK_SECONDS - second) / FADE_SECONDS));

/** A play with its own mark, by the name it is told by. */
export type PlayName =
	| "kill"
	| "siege"
	| "dive"
	| "diveDenied"
	| "invade"
	| "roam";

const PLAY_NAMES: ReadonlySet<string> = new Set<PlayName>([
	"kill",
	"siege",
	"dive",
	"diveDenied",
	"invade",
	"roam",
]);

export const isPlayName = (kind: string): kind is PlayName =>
	PLAY_NAMES.has(kind);

export interface PlayMark {
	kind: PlayName;
	/** The side that won the play. */
	side: Side;
	/** Second of the game it happened at. */
	at: number;
	world: World;
	/** Plates the winner took. */
	plates: number;
	/** Who died in a kill, a dive or an invade, for their portrait. */
	victim?: string | undefined;
}

/** Plays whose mark shows the one who died. */
const WITH_VICTIM: ReadonlySet<PlayName> = new Set<PlayName>([
	"kill",
	"dive",
	"diveDenied",
	"invade",
]);

/**
 * Where a play with no tower of its own is drawn in each zone: a lane at its
 * bend or centre, a jungle quarter at its buff camp, a pit or a base at its
 * centre (read off the minimap, game coordinates of `rift-layout`).
 */
export const ZONE_POINTS: Readonly<Record<MatchEvent["zone"], World>> = {
	"lane-top": [1700, 13200],
	"lane-mid": [7400, 7450],
	"lane-bot": [13200, 1700],
	"jungle-blue-top": [3800, 7900],
	"jungle-blue-bot": [7700, 3900],
	"jungle-red-top": [7100, 10900],
	"jungle-red-bot": [10900, 6900],
	"dragon-pit": PITS.dragon,
	"baron-pit": PITS.baron,
	"base-blue": STRUCTURES.blue.nexus,
	"base-red": STRUCTURES.red.nexus,
};

const LANES: Partial<Record<MatchEvent["zone"], Lane>> = {
	"lane-top": "top",
	"lane-mid": "mid",
	"lane-bot": "bot",
};

const other = (side: Side): Side => (side === "blue" ? "red" : "blue");

/** The tower a siege or a dive went at: the one of the side that did not start it. */
function towerOf(event: MatchEvent): World | undefined {
	if (event.kind !== "siege" && event.kind !== "dive") return undefined;
	if (event.tier === undefined) return undefined;
	const base = STRUCTURES[other(event.initiator ?? event.side)];
	if (event.tier === 4) return base.nexusTowers[0];
	const lane = LANES[event.zone];
	return lane && base.lanes[lane].towers[event.tier - 1];
}

/** The plays still marked on the map at `second`, newest first, one per spot. */
export function playsAt(facts: MatchView["facts"], second: number): PlayMark[] {
	const marks = new Map<string, PlayMark>();
	for (const event of facts) {
		if (event.type !== "match.event") continue;
		const kind = namedKind(event);
		if (!isPlayName(kind)) continue;
		const at = eventSecond(event);
		if (at > second || second - at >= PLAY_MARK_SECONDS) continue;
		const world = towerOf(event) ?? ZONE_POINTS[event.zone];
		const spot = world.join();
		const kept = marks.get(spot);
		if (kept && kept.at > at) continue;
		marks.set(spot, {
			kind,
			side: event.side,
			at,
			world,
			plates: event.plates?.[event.side] ?? 0,
			victim: WITH_VICTIM.has(kind) ? event.kills[0]?.victim : undefined,
		});
	}
	return [...marks.values()].sort((a, b) => b.at - a.at);
}
