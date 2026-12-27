import type { MatchEvent, Side } from "@rift-legends/contracts";
import type { Lane } from "./map-state";
import { MID_GAME } from "./phase";
import { gameSecond } from "./player-state";

// Plan 45, E3 (#1397): a siege gives its side priority over the pits next to
// its lane for the rest of its minute and the next one, and so do the plates
// taken from 14:00, but not those of the laning phase (#2028). Reads no draw.

/** The pits a lane is next to: the dragon pit by bot and mid, the baron pit by top and mid. */
export type PitArea = "dragon" | "baron";

const NEXT_TO: Readonly<Record<PitArea, readonly Lane[]>> = {
	dragon: ["bot", "mid"],
	baron: ["top", "mid"],
};

/** The lanes next to `pit`. */
export const lanesNextTo = (pit: PitArea) => NEXT_TO[pit];

/** Who sieged each lane last, and the second that siege's priority ends. */
export type SiegePriority = Readonly<
	Record<Lane, { readonly side: Side; readonly until: number } | null>
>;

export const NO_SIEGES: SiegePriority = { top: null, mid: null, bot: null };

const LANE_OF_ZONE: Readonly<Partial<Record<MatchEvent["zone"], Lane>>> = {
	"lane-top": "top",
	"lane-mid": "mid",
	"lane-bot": "bot",
};

/** The priority after `event`: a siege gives its lane to its side until the next minute ends. */
export function markSiege(
	priority: SiegePriority,
	event: Pick<MatchEvent, "kind" | "zone" | "side" | "minute">,
): SiegePriority {
	const late = event.kind === "siege" && event.minute > MID_GAME;
	const lane = late ? LANE_OF_ZONE[event.zone] : undefined;
	if (!lane) return priority;
	return {
		...priority,
		[lane]: { side: event.side, until: gameSecond(event.minute + 2, 0) },
	};
}

/** Whether `side` has a siege's priority over `pit` at second `at` of the game. */
export const pitPriority = (
	priority: SiegePriority,
	pit: PitArea,
	side: Side,
	at: number,
) =>
	NEXT_TO[pit].some((lane) => {
		const held = priority[lane];
		return held !== null && held.side === side && at < held.until;
	});
