import type { Lane, Team } from "./timelines.ts";

/**
 * Where a position of a Riot timeline falls on Summoner's Rift (#1394), with
 * the zones of the simulation's minimap plus the river. Map units: blue's base
 * is the bottom-left corner (0, 0) and red's the top-right (about 14 800).
 * The edges are approximations, good enough to count plays over many games.
 */
export type Zone =
	| `lane-${Lane}`
	| `jungle-${"blue" | "red"}-${"top" | "bot"}`
	| "river"
	| "dragon-pit"
	| "baron-pit"
	| "base-blue"
	| "base-red";

type Point = readonly [number, number];

const nexus: Record<Team, Point> = { 100: [1550, 1660], 200: [13200, 13250] };
const pits = {
	"dragon-pit": [9866, 4414],
	"baron-pit": [5007, 10471],
} as const;
const baseRadius = 3300;
const pitRadius = 1000;
/** Lanes run along the map's edges; mid and the river along its diagonals. */
const sideLane = 2000;
const farSideLane = 12_900;
const mapDiagonal = 14_800;
const diagonalHalfWidth = 1400;

const near = ([x, y]: Point, [cx, cy]: Point, radius: number) =>
	(x - cx) ** 2 + (y - cy) ** 2 < radius ** 2;

export function zoneAt(x: number, y: number): Zone {
	const point: Point = [x, y];
	if (near(point, nexus[100], baseRadius)) return "base-blue";
	if (near(point, nexus[200], baseRadius)) return "base-red";
	if (near(point, pits["dragon-pit"], pitRadius)) return "dragon-pit";
	if (near(point, pits["baron-pit"], pitRadius)) return "baron-pit";
	if (x < sideLane || y > farSideLane) return "lane-top";
	if (y < sideLane || x > farSideLane) return "lane-bot";
	if (Math.abs(x - y) < diagonalHalfWidth) return "lane-mid";
	if (Math.abs(x + y - mapDiagonal) < diagonalHalfWidth) return "river";
	const side = x + y < mapDiagonal ? "blue" : "red";
	return `jungle-${side}-${y > x ? "top" : "bot"}`;
}

/**
 * Outer (tier 1) and inner (tier 2) lane turrets of each team, as Riot's
 * timelines place their `BUILDING_KILL` and plates.
 */
const turrets: Record<Team, Record<Lane, readonly [Point, Point]>> = {
	100: {
		top: [
			[981, 10441],
			[1512, 6699],
		],
		mid: [
			[5846, 6396],
			[5048, 4812],
		],
		bot: [
			[10504, 1029],
			[6919, 1483],
		],
	},
	200: {
		top: [
			[4318, 13875],
			[7943, 13411],
		],
		mid: [
			[8955, 8510],
			[9767, 10113],
		],
		bot: [
			[13866, 4505],
			[13327, 8226],
		],
	},
};

export function turretPosition(team: Team, lane: Lane, tier: 1 | 2): Point {
	const [outer, inner] = turrets[team][lane];
	return tier === 1 ? outer : inner;
}

/** A turret's attack range plus a champion's reach, in map units. */
const turretReach = 900;

/** The lane turrets of `team` that `x, y` is within reach of. */
export const turretsNear = (team: Team, x: number, y: number) =>
	(["top", "mid", "bot"] as const).flatMap((lane) =>
		([1, 2] as const)
			.filter((tier) =>
				near([x, y], turretPosition(team, lane, tier), turretReach),
			)
			.map((tier) => ({ lane, tier })),
	);
