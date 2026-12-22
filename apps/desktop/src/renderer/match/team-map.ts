import type { Drake, MapSnapshot, Side } from "@rift-legends/contracts";

// One team's base and objectives, read from a map snapshot. Pure, so the match
// panels and the minimap (plan 23) share the same reading of the map.

const LANES = ["top", "mid", "bot"] as const;
/** Lane towers from the outside in: they fall in this order. */
const TIERS = ["outer", "inner", "base"] as const;
const NEXUS_TOWERS = 2;
const TOTAL_TOWERS = LANES.length * TIERS.length + NEXUS_TOWERS;

type Lane = (typeof LANES)[number];
type Tier = (typeof TIERS)[number];
type Buff = keyof MapSnapshot[Side]["buffs"];

export interface TeamMap {
	towers: { standing: number; total: number };
	lanes: {
		lane: Lane;
		towers: { tier: Tier; standing: boolean }[];
		/** `respawnIn`: seconds until a destroyed inhibitor is back. */
		inhibitor: { standing: boolean; respawnIn: number | null };
	}[];
	nexus: {
		standing: boolean;
		/** `respawnIn`: seconds until a destroyed nexus tower is back (#883). */
		towers: { standing: boolean; respawnIn: number | null }[];
	};
	objectives: {
		dragons: number;
		soul: boolean;
		/** Its type; absent in older games (#913). */
		soulType?: Drake;
		grubs: number;
		heralds: number;
		barons: number;
		elders: number;
	};
	/** Active buffs with their remaining seconds. */
	effects: { kind: Buff; remaining: number }[];
}

const left = (minute: number, second: number) =>
	Math.max(0, minute * 60 - second);
/** Seconds from `second` until the second of the game `back` (#904). */
const until = (back: number, second: number) => Math.max(0, back - second);

/** The first towers to fall are the first back: `nexusRespawns` is soonest first. */
const nexusBack = (map: MapSnapshot[Side], index: number, second: number) => {
	const back = map.nexusRespawns[index];
	return back === undefined ? null : until(back, second);
};

/**
 * A side's view of `map` at `second` of the game. Once the game is over, with
 * the side's `result`, its nexus is down if it lost and nothing counts down to
 * a respawn: the game ended before anything came back (#1073).
 */
export function teamMap(
	map: MapSnapshot[Side],
	second: number,
	result?: "won" | "lost",
): TeamMap {
	const over = result !== undefined;
	const lanes = LANES.map((lane) => {
		const back = map.inhibitors[lane];
		return {
			lane,
			towers: TIERS.map((tier, index) => ({
				tier,
				standing: map.towers[lane] <= index,
			})),
			inhibitor: {
				standing: back === null,
				respawnIn: back === null || over ? null : until(back, second),
			},
		};
	});
	const lost =
		LANES.reduce((sum, lane) => sum + map.towers[lane], 0) + map.nexusTowers;
	const buffs: Buff[] = ["herald", "baron", "elder"];
	return {
		towers: { standing: TOTAL_TOWERS - lost, total: TOTAL_TOWERS },
		lanes,
		nexus: {
			standing: result !== "lost",
			towers: Array.from({ length: NEXUS_TOWERS }, (_, index) => ({
				standing: map.nexusTowers <= index,
				respawnIn:
					index < map.nexusTowers && !over
						? nexusBack(map, index, second)
						: null,
			})),
		},
		objectives: {
			dragons: map.dragons,
			soul: map.soul,
			...(map.soulType && { soulType: map.soulType }),
			grubs: map.grubs,
			heralds: map.heralds,
			barons: map.barons,
			elders: map.elders,
		},
		effects: buffs.flatMap((kind) => {
			const until = map.buffs[kind];
			const remaining = until === null ? 0 : left(until, second);
			return remaining > 0 ? [{ kind, remaining }] : [];
		}),
	};
}
