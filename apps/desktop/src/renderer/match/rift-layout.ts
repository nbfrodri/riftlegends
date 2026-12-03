import type { Side } from "@rift-legends/contracts";

// Where each structure and pit stands on Summoner's Rift (map 11), in the
// game's own coordinates: x grows right and y grows up, from blue's base in the
// bottom left to red's in the top right (#876).
//
// Sources:
// - Minimap bounds: hextechdocs, map data
//   (https://hextechdocs.dev/tag/map-data/). The minimap image covers
//   (-120, -120) to (14870, 14980).
// - Turrets and inhibitors: Bayes Esports, «Tower coordinates», LoL Data
//   Portal, read on archive.org
//   (https://web.archive.org/web/2023/https://docs.bayesesports.com/docs-data-portal/misc/tower_coords).
// - Nexus turrets nudged about 150 units off the nexus so their icons do not
//   touch it; the nexus and the pit centres are read off the minimap image.

export type World = readonly [x: number, y: number];
export type Lane = "top" | "mid" | "bot";

const MIN: World = [-120, -120];
const MAX: World = [14870, 14980];

/** A world position as a percentage of the minimap, from its top left corner. */
export function mapPoint([x, y]: World): { left: number; top: number } {
	return {
		left: ((x - MIN[0]) / (MAX[0] - MIN[0])) * 100,
		top: ((MAX[1] - y) / (MAX[1] - MIN[1])) * 100,
	};
}

interface Base {
	/** Each lane's towers from the outside in, then its inhibitor. */
	lanes: Record<
		Lane,
		{ towers: readonly [World, World, World]; inhibitor: World }
	>;
	nexusTowers: readonly [World, World];
	nexus: World;
}

export const STRUCTURES: Readonly<Record<Side, Base>> = {
	blue: {
		lanes: {
			top: {
				towers: [
					[981, 10441],
					[1512, 6699],
					[1169, 4287],
				],
				inhibitor: [1169, 3573],
			},
			mid: {
				towers: [
					[5846, 6396],
					[5048, 4812],
					[3651, 3696],
				],
				inhibitor: [3203, 3208],
			},
			bot: {
				towers: [
					[10504, 1029],
					[6919, 1483],
					[4281, 1253],
				],
				inhibitor: [3454, 1241],
			},
		},
		nexusTowers: [
			[1794, 2412],
			[2323, 1841],
		],
		nexus: [1440, 1550],
	},
	red: {
		lanes: {
			top: {
				towers: [
					[4318, 13875],
					[7943, 13411],
					[10481, 13650],
				],
				inhibitor: [11261, 13659],
			},
			mid: {
				towers: [
					[8955, 8510],
					[9767, 10113],
					[11134, 11207],
				],
				inhibitor: [11603, 11667],
			},
			bot: {
				towers: [
					[13866, 4505],
					[13327, 8226],
					[13624, 10572],
				],
				inhibitor: [13598, 11316],
			},
		},
		nexusTowers: [
			[12565, 12942],
			[12906, 12578],
		],
		nexus: [13380, 13370],
	},
};

/** The centre of each pit. */
export const PITS: Readonly<Record<"baron" | "dragon", World>> = {
	baron: [5007, 10471],
	dragon: [9866, 4414],
};
