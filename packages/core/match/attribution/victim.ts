import { ROLES, type Role, type Side } from "@rift-legends/contracts";
import ganks from "../../content/real/pro-ganks.json";
import plays from "../../content/real/pro-plays.json";
import { weighted } from "../../rng/helpers";
import { SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng, type Rng } from "../../rng/streams";
import type { Lane, MatchState } from "../state";
import type { KillSlot } from "./attribute";
import { meleeWeighted } from "./champion-weights";
import { FIGHT_DEATHS } from "./fight-draw";

/**
 * Weight of the ADC and the support to die in the bot lane: their pro deaths
 * before 14:00, the lane phase (Leaguepedia, 1,721 Riot timelines of 2026).
 * The support dies a little more often (#410).
 */
export const BOT_LANE_DEATHS = { bot: 2271, support: 2589 } as const;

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

/** One of the `alive` among `roles`, by their `deaths`; no draw with fewer than two. */
function drawOne(
	state: MatchState,
	slot: KillSlot,
	roles: readonly Role[],
	alive: readonly Role[],
	deaths: Readonly<Partial<Record<Role, number>>>,
	weigh = (_: readonly Role[], weights: readonly number[]) => weights,
): Role | undefined {
	const up = roles.filter((role) => alive.includes(role));
	if (up.length < 2) return up[0];
	const weights = up.map((role) => deaths[role] ?? 0);
	return up[weighted(victimRng(state, slot), weigh(up, weights))];
}

/** The laners of the bot lane, either of whom may die in it. */
const BOT_LANERS = ["bot", "support"] as const;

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
	return drawOne(state, slot, BOT_LANERS, alive, BOT_LANE_DEATHS);
}

/**
 * The living laner a gank in `lane` takes first; in bot, by the pros' first
 * victims. His mobility counts later, in whether the gank goes on
 * (`gankGoesOn`).
 */
export function gankVictim(
	state: MatchState,
	lane: Lane,
	slot: KillSlot,
	alive: readonly Role[],
): Role | undefined {
	if (lane !== "bot") return alive.includes(lane) ? lane : undefined;
	return drawOne(state, slot, BOT_LANERS, alive, ganks.gankTrades.firstBot);
}

/**
 * Who of `side`, which lost a hunt, dies in it, among the `alive`, by their
 * pro deaths in hunts (`HUNT_DEATHS`) and whether the support is melee, with
 * the weight of the fights (#1869). In this single draw a melee one falls 1.85
 * times as often as a ranged one with the five up; over all the lone deaths
 * from 14:00 it gives 1.70 (the pros' 1.61, standard error 0.09). None when
 * nobody is up.
 */
export function huntVictim(
	state: MatchState,
	side: Side,
	slot: KillSlot,
	alive: readonly Role[],
): Role | undefined {
	return drawOne(state, slot, ROLES, alive, HUNT_DEATHS, (roles, weights) =>
		meleeWeighted(state, side, roles, weights),
	);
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
	while (victims.length < count && left.length > 0) {
		const index = weighted(
			rng,
			meleeWeighted(
				state,
				side,
				left,
				left.map((role) => FIGHT_DEATHS[role]),
			),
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
	return drawOne(state, slot, ROLES, alive, deaths);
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
	return drawOne(state, slot, ROLES, alive, deaths);
}
