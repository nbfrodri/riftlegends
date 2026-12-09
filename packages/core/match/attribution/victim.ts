import type { Role } from "@rift-legends/contracts";
import { weighted } from "../../rng/helpers";
import { SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import type { Lane, MatchState } from "../state";
import type { KillSlot } from "./attribute";

/**
 * Weight of the ADC and the support to die in the bot lane: their pro deaths
 * before 14:00, the lane phase (Leaguepedia, 1,721 Riot timelines of 2026).
 * The support dies a little more often (#410).
 */
const BOT_LANE_DEATHS = { bot: 2271, support: 2589 } as const;

/**
 * Who of the side that lost a lane exchange dies in it, among the `alive`:
 * the laner in top and mid, the ADC or the support in the bot lane, by their
 * pro deaths. None when nobody of that lane is up. The bot lane draws from its
 * own stream `(seed, matchVictim, game, minute, contest, event, kill)`, so it
 * never moves the draws that resolve the contest or attribute the kill.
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
	const { seed, game } = state.context;
	const rng = createRng(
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
	return roles[
		weighted(
			rng,
			roles.map((role) => BOT_LANE_DEATHS[role]),
		)
	];
}
