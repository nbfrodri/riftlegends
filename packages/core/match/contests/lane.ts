import type { Role, Side } from "@rift-legends/contracts";
import { idiv } from "../../math/int";
import { pick } from "../../rng/helpers";
import { CONTEST_IDS } from "../../rng/scopes";
import { attribute } from "../attribution/attribute";
import { gankVictim, laneVictim } from "../attribution/victim";
import { killFactor } from "../champion-kind";
import { aliveRoles, gameSecond } from "../player-state";
import { presenceOf, upAt, weightsOf } from "../presence";
import { type MatchState, other } from "../state";
import { type Contest, type ContestEvent, paid, roll } from "./contest";
import { edge, outcome } from "./edge";

type Lane = "top" | "mid" | "bot";

const LANE_MINUTES = new Set([3, 6, 9, 12]);
const GANK_LANES = ["top", "mid", "bot"] as const;
const GANK_MINUTES = new Set([4, 6, 8, 10, 12, 14]);
/** Gold for winning a lane contest without a kill: plates, farm and pressure. */
const LANE_GOLD = 150;
/**
 * Chance, per 10,000, that a won lane contest ends in a kill. In a duel it
 * moves with the winner's kind, as often as the pros of that kind score:
 * a tank rarely finishes his laner (plan 08, #326).
 */
const SOLO_KILL = 2500;
const soloKill = (state: MatchState, winner: Side, lane: Lane) =>
	lane === "bot"
		? SOLO_KILL
		: idiv(
				SOLO_KILL * killFactor(lane, state.context[winner].kinds[lane]),
				1000,
			);

export function kill(
	state: MatchState,
	winner: Side,
	killer: Role,
	victim: Role,
	assists: readonly Role[],
) {
	const us = state.context[winner].players;
	return {
		killer: us[killer],
		victim: state.context[other(winner)].players[victim],
		assists: assists.map((role) => us[role]),
	};
}

/**
 * Kills pay one assist bag when the exchange has a second player (the support
 * or the jungler), however many of them help: the number of assists never
 * moves the gold, so it never moves the game (plan 08, R4).
 */
function gold(
	state: MatchState,
	winner: Side,
	kills: ContestEvent["kills"],
	bagged: boolean,
	extra = 0,
) {
	const { economy } = state.context.rules;
	const earned = kills.length * (economy.kill + (bagged ? economy.assist : 0));
	return paid(winner, earned + extra);
}

/** The two laners of `lane` trade for farm, pressure and sometimes a kill. */
const laneContest = (lane: Lane, id: number): Contest => ({
	id,
	due: (state) => LANE_MINUTES.has(state.minute),
	resolve(state, rng, second) {
		const at = gameSecond(state.minute, second);
		const result = edge(state, "lane", {}, lane, at);
		// With both laners down there is nothing to contest.
		const weights = weightsOf(state.context.rules, "lane", lane);
		const up = upAt(state, at);
		if (presenceOf(weights, up.blue) + presenceOf(weights, up.red) === 0) {
			return [];
		}
		const winner: Side = roll(rng, result.blue) ? "blue" : "red";
		const duo = lane === "bot";
		const mine = aliveRoles(state, winner, at);
		const slot = { contest: id, event: 0, kill: 0 };
		// The kill needs a laner of the loser up (the ADC or the support in the
		// bot lane, #410) and someone of the winner's lane.
		const victim =
			roll(rng, soloKill(state, winner, lane)) &&
			(duo
				? mine.includes("bot") || mine.includes("support")
				: mine.includes(lane))
				? laneVictim(state, lane, slot, aliveRoles(state, other(winner), at))
				: undefined;
		const kills =
			victim === undefined
				? []
				: (() => {
						const { killer, assists } = attribute(
							state,
							winner,
							duo ? { kind: "duo" } : { kind: "duel", lane },
							slot,
							mine,
						);
						return [kill(state, winner, killer, victim, assists)];
					})();
		return [
			{
				kind: "lane",
				side: winner,
				zone: `lane-${lane}`,
				second,
				kills,
				gold: gold(state, winner, kills, duo, LANE_GOLD),
				...outcome(result, winner),
			},
		];
	},
});

/** A jungler ganks a lane; if it fails, the laners turn it around. */
const gank: Contest = {
	id: CONTEST_IDS.gank,
	due: (state) => GANK_MINUTES.has(state.minute),
	resolve(state, rng, second) {
		const at = gameSecond(state.minute, second);
		// The spells of the lane it hits count (#374), so the edge needs the
		// lane, the draw after the winner's: read ahead on a copy, every draw
		// stays where it was (C1).
		const ahead = rng.clone();
		roll(ahead, 0);
		const result = edge(state, "jungle", {}, pick(ahead, GANK_LANES), at);
		const winner: Side = roll(rng, result.blue) ? "blue" : "red";
		const lane = pick(rng, GANK_LANES);
		const mine = aliveRoles(state, winner, at);
		const slot = { contest: CONTEST_IDS.gank, event: 0, kill: 0 };
		// A gank needs the winner's jungler and, of the loser, a laner of the
		// lane or the jungler up: either may die (#1227).
		const victim = mine.includes("jungle")
			? gankVictim(state, lane, slot, aliveRoles(state, other(winner), at))
			: undefined;
		const kills =
			victim === undefined
				? []
				: (() => {
						const { killer, assists } = attribute(
							state,
							winner,
							{ kind: "gank", lane },
							slot,
							mine,
						);
						return [kill(state, winner, killer, victim, assists)];
					})();
		return [
			{
				kind: "gank",
				side: winner,
				zone: `lane-${lane}`,
				second,
				kills,
				gold: gold(state, winner, kills, true),
				...outcome(result, winner),
			},
		];
	},
};

export const LANE_CONTESTS: readonly Contest[] = [
	laneContest("top", CONTEST_IDS.laneTop),
	laneContest("mid", CONTEST_IDS.laneMid),
	laneContest("bot", CONTEST_IDS.laneBot),
	gank,
];
