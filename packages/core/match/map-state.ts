import type { MatchEvent } from "@rift-legends/contracts";
import { minuteOf } from "./objective-state";

export type Lane = "top" | "mid" | "bot";
export const LANES: readonly Lane[] = ["top", "mid", "bot"];

export interface SideMap {
	/** Towers this side has lost in each lane (0–3). */
	readonly towers: Readonly<Record<Lane, number>>;
	/**
	 * Minute each of the two nexus towers is back; it is down while that is
	 * later. They rebuild since season 2025 (#883).
	 */
	readonly nexusTowers: readonly [number, number];
	/** Minute each lost inhibitor is back; it is down while that is later. */
	readonly inhibitors: Readonly<Record<Lane, number>>;
}

export const inhibitorDown = (side: SideMap, minute: number) =>
	LANES.some((lane) => side.inhibitors[lane] > minute);

/** How many nexus towers of `side` are down at `minute`. */
export const nexusTowersDown = (
	side: Pick<SideMap, "nexusTowers">,
	minute: number,
) => side.nexusTowers.filter((back) => back > minute).length;

/** The nexus towers once one that stands at `minute` falls, down until `back`. */
export function felledNexusTower(
	towers: SideMap["nexusTowers"],
	minute: number,
	back: number,
): SideMap["nexusTowers"] {
	const [first, second] = towers;
	return first <= minute ? [back, second] : [first, back];
}

const lane = (event: MatchEvent) => event.zone.slice("lane-".length) as Lane;

/** Respawn times of the structures that rebuild, in seconds. */
export interface Rebuilds {
	readonly inhibitorRespawn: number;
	readonly nexusTowerRespawn: number;
}

// Both use the inhibitor's reckoning: back `minuteOf(respawn)` minutes after
// the minute it fell (#904 reviews it for both).
export function markStructure<T extends SideMap>(
	lost: T,
	e: MatchEvent,
	rules: Rebuilds,
): T {
	if (e.kind === "inhibitor") {
		return {
			...lost,
			inhibitors: {
				...lost.inhibitors,
				[lane(e)]: e.minute + minuteOf(rules.inhibitorRespawn),
			},
		};
	}
	return e.tier === 4
		? {
				...lost,
				nexusTowers: felledNexusTower(
					lost.nexusTowers,
					e.minute,
					e.minute + minuteOf(rules.nexusTowerRespawn),
				),
			}
		: {
				...lost,
				towers: { ...lost.towers, [lane(e)]: lost.towers[lane(e)] + 1 },
			};
}
