import type { MatchEvent, Role } from "@rift-legends/contracts";
import { gameSecond } from "./player-state";

export type Lane = "top" | "mid" | "bot";
export const LANES: readonly Lane[] = ["top", "mid", "bot"];

/** The laners of each lane: the ADC and the support share the bot lane. */
export const LANERS: Readonly<Record<Lane, readonly Role[]>> = {
	top: ["top"],
	mid: ["mid"],
	bot: ["bot", "support"],
};

export interface SideMap {
	/**
	 * Towers this side has lost in each lane (0–3), counting those that fall
	 * later in the current minute; a play at a given second reads
	 * `towersDownAt` instead (#1548, #1588).
	 */
	readonly towers: Readonly<Record<Lane, number>>;
	/**
	 * Second of the game each lost tower of a lane fell, in order: a play
	 * resolved after the structures of its minute sees only those down at
	 * its own second (#1548).
	 */
	readonly towerSeconds: Readonly<Record<Lane, readonly number[]>>;
	/**
	 * Second of the game each of the two nexus towers is back; it is down
	 * while that is later. They rebuild since season 2025 (#883).
	 */
	readonly nexusTowers: readonly [number, number];
	/** Second of the game each lost inhibitor is back; it is down until then. */
	readonly inhibitors: Readonly<Record<Lane, number>>;
}

/** Whether one of `side`'s inhibitors is down at second `at` of the game. */
export const inhibitorDown = (side: Pick<SideMap, "inhibitors">, at: number) =>
	LANES.some((lane) => side.inhibitors[lane] > at);

/**
 * How many of `side`'s towers of `lane` are down at second `at` of the game:
 * one that falls later in the minute still stands (#1548, #1570).
 */
export const towersDownAt = (
	side: Pick<SideMap, "towerSeconds">,
	lane: Lane,
	at: number,
) => side.towerSeconds[lane].filter((fell) => fell <= at).length;

/** How many nexus towers of `side` are down at second `at` of the game. */
export const nexusTowersDown = (
	side: Pick<SideMap, "nexusTowers">,
	at: number,
) => side.nexusTowers.filter((back) => back > at).length;

/** Health, in percent, a nexus tower is back with (wiki, patch V26.01). */
export const REBUILT_HEALTH = 40;

/**
 * Whether the nexus tower of `towers` that falls next at `at` has fallen
 * before and rebuilt, at `REBUILT_HEALTH` (#883, #904).
 */
export function rebuiltNexusTower(towers: SideMap["nexusTowers"], at: number) {
	const [first, second] = towers;
	const next = first <= at ? first : second;
	return next > 0 && next <= at;
}

/** How many nexus towers of `side` stand at `at` after a rebuild. */
export const rebuiltNexusTowers = (
	side: Pick<SideMap, "nexusTowers">,
	at: number,
) => side.nexusTowers.filter((back) => back > 0 && back <= at).length;

/** The nexus towers once one that stands at `at` falls, down until `back`. */
export function felledNexusTower(
	towers: SideMap["nexusTowers"],
	at: number,
	back: number,
): SideMap["nexusTowers"] {
	const [first, second] = towers;
	return first <= at ? [back, second] : [first, back];
}

const lane = (event: MatchEvent) => event.zone.slice("lane-".length) as Lane;

/** Respawn times of the structures that rebuild, in seconds. */
export interface Rebuilds {
	readonly inhibitorRespawn: number;
	readonly nexusTowerRespawn: number;
}

/** Plates a side has lost of the standing tower of each lane (plan 45, #1395). */
export type LostPlates = Readonly<Record<Lane, number>>;

/** Plates of each lane tower, and the towers that have them (26.01). */
export const PLATES = 5;
const TOWERS_WITH_PLATES = 3;
/** Gold each plate stands for (plan 45, E1 and E3). */
export const PLATE_GOLD = 120;

/**
 * Plates left on the standing tower of `lane` of a side that has lost
 * `towers` and `plates`: none once its three lane towers are down.
 */
export const platesLeft = (
	towers: Readonly<Record<Lane, number>>,
	plates: LostPlates,
	lane: Lane,
) => (towers[lane] >= TOWERS_WITH_PLATES ? 0 : PLATES - plates[lane]);

/**
 * The loser's plates after `e`: a won lane or a siege takes some off its
 * standing tower, and a lane tower that falls takes the rest with it and
 * leaves the next one with all of them (V10).
 */
export function markPlates(plates: LostPlates, e: MatchEvent): LostPlates {
	if (e.kind === "tower" && e.tier !== undefined && e.tier <= 3)
		return { ...plates, [lane(e)]: 0 };
	const taken = e.plates?.[e.side] ?? 0;
	if ((e.kind !== "lane" && e.kind !== "siege") || taken === 0) return plates;
	return { ...plates, [lane(e)]: plates[lane(e)] + taken };
}

/** Both are back their respawn after the second they fell (#904). */
export function markStructure<T extends SideMap>(
	lost: T,
	e: MatchEvent,
	rules: Rebuilds,
): T {
	const fell = gameSecond(e.minute, e.second);
	if (e.kind === "inhibitor") {
		return {
			...lost,
			inhibitors: {
				...lost.inhibitors,
				[lane(e)]: fell + rules.inhibitorRespawn,
			},
		};
	}
	return e.tier === 4
		? {
				...lost,
				nexusTowers: felledNexusTower(
					lost.nexusTowers,
					fell,
					fell + rules.nexusTowerRespawn,
				),
			}
		: {
				...lost,
				towers: { ...lost.towers, [lane(e)]: lost.towers[lane(e)] + 1 },
				towerSeconds: {
					...lost.towerSeconds,
					[lane(e)]: [...lost.towerSeconds[lane(e)], fell],
				},
			};
}
