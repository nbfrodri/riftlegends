import { ROLES, type Role, type Side } from "@rift-legends/contracts";
import plays from "../../content/real/pro-plays.json";
import { weighted } from "../../rng/helpers";
import { SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng, type Rng } from "../../rng/streams";
import type { Lane, MatchState } from "../state";
import type { KillSlot } from "./attribute";
import { meleeWeight, mobilityWeight } from "./champion-weights";

/**
 * Weight of the ADC and the support to die in the bot lane: their pro deaths
 * before 14:00, the lane phase (Leaguepedia, 1,721 Riot timelines of 2026).
 * The support dies a little more often (#410).
 */
const BOT_LANE_DEATHS = { bot: 2271, support: 2589 } as const;

/**
 * Weight of each role to die in a gank: its pro deaths before 14:00 within
 * 15 s of another death, a gank or a skirmish rather than a solo kill
 * (Leaguepedia, 1,721 Riot timelines of 2026). The jungler can die in a gank
 * of any of the three lanes and a laner only in his own, so each laner counts
 * three times (#1227).
 */
const GANK_DEATHS: Readonly<Record<Role, number>> = {
	top: 812 * 3,
	jungle: 1639,
	mid: 1041 * 3,
	bot: 1405 * 3,
	support: 1702 * 3,
};

/**
 * Weight of each role to die in a fight: its pro deaths from 14:00, when the
 * fights start (same timelines, #1227).
 */
const FIGHT_DEATHS: Readonly<Record<Role, number>> = {
	top: 7689,
	jungle: 8173,
	mid: 7120,
	bot: 6597,
	support: 7653,
};

/**
 * Weight of each role to die in a hunt: its pro deaths from 14:00 with no
 * other death 15 s before or after (E0, the 1,721 timelines of 2026; K64).
 */
const HUNT_DEATHS: Readonly<Record<Role, number>> = {
	top: 1997,
	jungle: 1491,
	mid: 1550,
	bot: 872,
	support: 1310,
};

/** The laners of each lane: the ADC and the support share the bot lane. */
const LANERS: Readonly<Record<Lane, readonly Role[]>> = {
	top: ["top"],
	mid: ["mid"],
	bot: ["bot", "support"],
};

/**
 * The victims' own stream, `(seed, matchVictim, game, minute, contest, event,
 * kill)`, so drawing them never moves the draws that resolve the contest or
 * attribute the kill.
 */
function victimRng(state: MatchState, slot: KillSlot): Rng {
	const { seed, game } = state.context;
	return createRng(
		deriveSeed(
			seed,
			SCOPES.matchVictim,
			game,
			state.minute,
			slot.contest,
			slot.event,
			slot.kill,
		),
	);
}

/**
 * Who of the side that lost a lane exchange dies in it, among the `alive`:
 * the laner in top and mid, the ADC or the support in the bot lane, by their
 * pro deaths. None when nobody of that lane is up.
 */
export function laneVictim(
	state: MatchState,
	lane: Lane,
	slot: KillSlot,
	alive: readonly Role[],
): Role | undefined {
	if (lane !== "bot") return alive.includes(lane) ? lane : undefined;
	const roles = (["bot", "support"] as const).filter((role) =>
		alive.includes(role),
	);
	if (roles.length < 2) return roles[0];
	return roles[
		weighted(
			victimRng(state, slot),
			roles.map((role) => BOT_LANE_DEATHS[role]),
		)
	];
}

/**
 * Who of `side`, which lost a gank, dies in it, among the `alive`: a laner of
 * the ganked lane or the jungler, by their pro deaths in early skirmishes
 * (`GANK_DEATHS`) and the laners' mobility (#1548). None when none of them is
 * up.
 */
export function gankVictim(
	state: MatchState,
	side: Side,
	lane: Lane,
	slot: KillSlot,
	alive: readonly Role[],
): Role | undefined {
	const roles = [...LANERS[lane], "jungle" as const].filter((role) =>
		alive.includes(role),
	);
	if (roles.length < 2) return roles[0];
	const { mobility } = state.context[side];
	return roles[
		weighted(
			victimRng(state, slot),
			roles.map(
				(role) =>
					GANK_DEATHS[role] * mobilityWeight("gank", role, mobility[role]),
			),
		)
	];
}

/**
 * Who of `side` dies in a dive of `lane` the attacker won, among the
 * `alive`: the laner in top and mid; in the bot lane the ADC or the support,
 * by their pro deaths and their mobility (#1548). None when nobody of that
 * lane is up.
 */
export function diveVictim(
	state: MatchState,
	side: Side,
	lane: Lane,
	slot: KillSlot,
	alive: readonly Role[],
): Role | undefined {
	if (lane !== "bot") return alive.includes(lane) ? lane : undefined;
	const roles = (["bot", "support"] as const).filter((role) =>
		alive.includes(role),
	);
	if (roles.length < 2) return roles[0];
	const { mobility } = state.context[side];
	return roles[
		weighted(
			victimRng(state, slot),
			roles.map(
				(role) =>
					BOT_LANE_DEATHS[role] * mobilityWeight("dive", role, mobility[role]),
			),
		)
	];
}

/**
 * Who of the side that lost a hunt dies in it, among the `alive`, by their
 * pro deaths in hunts (`HUNT_DEATHS`). None when nobody is up.
 */
export function huntVictim(
	state: MatchState,
	slot: KillSlot,
	alive: readonly Role[],
): Role | undefined {
	const roles = ROLES.filter((role) => alive.includes(role));
	if (roles.length < 2) return roles[0];
	return roles[
		weighted(
			victimRng(state, slot),
			roles.map((role) => HUNT_DEATHS[role]),
		)
	];
}

/**
 * Who of `side`, in a fight, dies in it: `count` different roles among the
 * `alive` (all of them when fewer are up), one after another by their pro
 * deaths from 14:00 (`FIGHT_DEATHS`) and whether the support is melee
 * (#1548).
 */
export function fightVictims(
	state: MatchState,
	side: Side,
	slot: KillSlot,
	alive: readonly Role[],
	count: number,
): Role[] {
	const left = ROLES.filter((role) => alive.includes(role));
	const victims: Role[] = [];
	if (count <= 0 || left.length === 0) return victims;
	const rng = victimRng(state, slot);
	const { melee } = state.context[side];
	while (victims.length < count && left.length > 0) {
		const index = weighted(
			rng,
			left.map((role) => FIGHT_DEATHS[role] * meleeWeight(role, melee[role])),
		);
		victims.push(left[index] as Role);
		left.splice(index, 1);
	}
	return victims;
}

/**
 * Who of the invaded side dies in an invade, among the `alive`, by the pros'
 * victims (`pro-plays.json`, `invades`): of the level-1 deaths in minutes 1
 * and 2, of the lone kills in their own jungle after (plan 45, E5). None when
 * nobody is up.
 */
export function invadeVictim(
	state: MatchState,
	slot: KillSlot,
	alive: readonly Role[],
	levelOne: boolean,
): Role | undefined {
	const { victims, level1 } = plays.invades;
	const deaths = levelOne ? level1.victims : victims;
	const roles = ROLES.filter((role) => alive.includes(role));
	if (roles.length < 2) return roles[0];
	return roles[
		weighted(
			victimRng(state, slot),
			roles.map((role) => deaths[role]),
		)
	];
}

/**
 * The second enemy a roam finishes in `lane`, among the `alive`, by the pros'
 * victims of the roam kills in moments of two or more deaths in that lane
 * (`pro-plays.json`, `roams`; plan 45, E6). None when nobody is up.
 */
export function roamVictim(
	state: MatchState,
	lane: Lane,
	slot: KillSlot,
	alive: readonly Role[],
): Role | undefined {
	const deaths = plays.roams.victims[`lane-${lane}`];
	const roles = ROLES.filter((role) => alive.includes(role));
	if (roles.length < 2) return roles[0];
	return roles[
		weighted(
			victimRng(state, slot),
			roles.map((role) => deaths[role]),
		)
	];
}
