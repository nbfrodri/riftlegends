import type { MatchEvent, Role } from "@rift-legends/contracts";
import { idiv, min } from "../math/int";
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
	/** The last fall of each nexus tower, in the order of `nexusTowers`. */
	readonly nexusTowerFalls: readonly [LastFall, LastFall];
	/** Second of the game each lost inhibitor is back; it is down until then. */
	readonly inhibitors: Readonly<Record<Lane, number>>;
	/** The last fall of each lane's inhibitor. */
	readonly inhibitorFalls: Readonly<Record<Lane, LastFall>>;
}

/**
 * The last fall of a structure that rebuilds: the second of the game it fell
 * and the second it was back before it. A play earlier than the fall, later
 * in the same minute, reads it as it was (#1597).
 */
export interface LastFall {
	readonly second: number;
	readonly before: number;
}

/** A structure that has not fallen. */
export const NO_FALL: LastFall = { second: 0, before: 0 };

/** The second a structure that is back at `back` is back, as seen at `at`. */
const backAt = (back: number, fall: LastFall, at: number) =>
	at < fall.second ? fall.before : back;

type NexusTowers = Pick<SideMap, "nexusTowers" | "nexusTowerFalls">;
type Inhibitors = Pick<SideMap, "inhibitors" | "inhibitorFalls">;

/** Second each of `side`'s nexus towers is back, as seen at second `at`. */
export const nexusTowersAt = (
	side: NexusTowers,
	at: number,
): SideMap["nexusTowers"] => [
	backAt(side.nexusTowers[0], side.nexusTowerFalls[0], at),
	backAt(side.nexusTowers[1], side.nexusTowerFalls[1], at),
];

/** Whether `side`'s inhibitor of `lane` is down at second `at` of the game. */
export const inhibitorDownIn = (side: Inhibitors, lane: Lane, at: number) =>
	backAt(side.inhibitors[lane], side.inhibitorFalls[lane], at) > at;

/** Whether one of `side`'s inhibitors is down at second `at` of the game. */
export const inhibitorDown = (side: Inhibitors, at: number) =>
	LANES.some((lane) => inhibitorDownIn(side, lane, at));

/** How many of `side`'s inhibitors are down at second `at` of the game. */
export const inhibitorsDown = (side: Inhibitors, at: number) =>
	LANES.filter((lane) => inhibitorDownIn(side, lane, at)).length;

/**
 * How many of `side`'s towers of `lane` are down at second `at` of the game:
 * one that falls later in the minute still stands (#1548, #1570).
 */
export const towersDownAt = (
	side: Pick<SideMap, "towers" | "towerSeconds">,
	lane: Lane,
	at: number,
) =>
	side.towers[lane] -
	side.towerSeconds[lane].filter((fell) => fell > at).length;

/** How many nexus towers of `side` are down at second `at` of the game. */
export const nexusTowersDown = (side: NexusTowers, at: number) =>
	nexusTowersAt(side, at).filter((back) => back > at).length;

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
export const rebuiltNexusTowers = (side: NexusTowers, at: number) =>
	nexusTowersAt(side, at).filter((back) => back > 0 && back <= at).length;

/** The nexus towers once one that stands at `at` falls, down until `back`. */
export function felledNexusTower(
	towers: SideMap["nexusTowers"],
	at: number,
	back: number,
): SideMap["nexusTowers"] {
	const [first, second] = towers;
	return first <= at ? [back, second] : [first, back];
}

/**
 * `side` once the nexus tower that stands at `at` falls, down until `back`;
 * the fall is kept for the plays earlier in its minute (#1597).
 */
export function fellNexusTower<T extends NexusTowers>(
	side: T,
	at: number,
	back: number,
): T {
	const [first, second] = side.nexusTowers;
	const [firstFall, secondFall] = side.nexusTowerFalls;
	return {
		...side,
		nexusTowers: felledNexusTower(side.nexusTowers, at, back),
		nexusTowerFalls:
			first <= at
				? [{ second: at, before: first }, secondFall]
				: [firstFall, { second: at, before: second }],
	};
}

/** `side` once its standing tower of `lane` falls at `at` (#1548). */
export function fellTower<T extends Pick<SideMap, "towers" | "towerSeconds">>(
	side: T,
	lane: Lane,
	at: number,
): T {
	return {
		...side,
		towers: { ...side.towers, [lane]: side.towers[lane] + 1 },
		towerSeconds: {
			...side.towerSeconds,
			[lane]: [...side.towerSeconds[lane], at],
		},
	};
}

/**
 * `side` once its inhibitor of `lane` falls at `at`, down until `back`; the
 * fall is kept for the plays earlier in its minute (#1597).
 */
export function fellInhibitor<T extends Inhibitors>(
	side: T,
	lane: Lane,
	at: number,
	back: number,
): T {
	return {
		...side,
		inhibitors: { ...side.inhibitors, [lane]: back },
		inhibitorFalls: {
			...side.inhibitorFalls,
			[lane]: { second: at, before: side.inhibitors[lane] },
		},
	};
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
/** Gold each plate stands for (plan 45, E1 and E3), before `OUTER_DECAY`. */
const PLATE_GOLD = 120;
/** From 11:00 an outer tower's plates lose 10 a minute, down to 80 at 15:00 (#2270). */
const OUTER_DECAY = { from: 11 * 60, perMinute: 10, most: 40 } as const;

/** Gold of a plate of a lane tower of `tier` taken at second `at` of the game. */
export function plateGold(tier: 1 | 2 | 3, at: number): number {
	const { from, perMinute, most } = OUTER_DECAY;
	if (tier !== 1 || at < from) return PLATE_GOLD;
	return PLATE_GOLD - min(idiv(at - from, 60) * perMinute, most);
}

/** What a lane tower pays apart from its plates, out of the rules' `full` gold. */
export const withoutPlates = (full: number) => full - PLATES * PLATE_GOLD;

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
 * The loser's plates after `e`: a siege or, before 15:00, the lanes take some
 * off its standing tower (a won lane did itself until #2028), and a lane tower that falls takes the rest with it and
 * leaves the next one with all of them (V10).
 */
export function markPlates(plates: LostPlates, e: MatchEvent): LostPlates {
	if (e.kind === "tower" && e.tier !== undefined && e.tier <= 3)
		return { ...plates, [lane(e)]: 0 };
	const taken = e.plates?.[e.side] ?? 0;
	if ((e.kind !== "lane" && e.kind !== "siege") || taken === 0) return plates;
	return { ...plates, [lane(e)]: plates[lane(e)] + taken };
}

/**
 * `lost` once `fallen` falls at second `at`: a lane tower or the inhibitor of
 * `lane`, or a nexus tower, of no lane. An inhibitor and a nexus tower are
 * back their respawn after it (#904).
 */
export function fellStructure<T extends SideMap>(
	lost: T,
	fallen: Pick<MatchEvent, "kind" | "tier">,
	lane: Lane,
	at: number,
	rules: Rebuilds,
): T {
	if (fallen.kind === "inhibitor")
		return fellInhibitor(lost, lane, at, at + rules.inhibitorRespawn);
	return fallen.tier === 4
		? fellNexusTower(lost, at, at + rules.nexusTowerRespawn)
		: fellTower(lost, lane, at);
}

/** `lost` once the structure of `e` falls at its second. */
export const markStructure = <T extends SideMap>(
	lost: T,
	e: MatchEvent,
	rules: Rebuilds,
): T => fellStructure(lost, e, lane(e), gameSecond(e.minute, e.second), rules);
