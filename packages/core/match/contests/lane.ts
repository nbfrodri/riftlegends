import type { Role, Side } from "@rift-legends/contracts";
import plays from "../../content/real/pro-plays.json";
import { idiv } from "../../math/int";
import { pick } from "../../rng/helpers";
import { CONTEST_IDS } from "../../rng/scopes";
import { attribute } from "../attribution/attribute";
import {
	gankGoesOn,
	lowMobility,
	withMarks,
} from "../attribution/champion-weights";
import { gankVictim, laneVictim } from "../attribution/victim";
import { killFactor } from "../champion-kind";
import { planCauses } from "../initiative";
import { laneGold } from "../lane-pressure";
import { PLATE_GOLD, platesLeft } from "../map-state";
import { aliveRoles, gameSecond } from "../player-state";
import { presenceOf, upAt, weightsOf } from "../presence";
import { type Calendar, VARIABLE } from "../schedule";
import { type MatchState, other } from "../state";
import { type Contest, type ContestEvent, paid, roll } from "./contest";
import { edge, outcome } from "./edge";

type Lane = "top" | "mid" | "bot";

const GANK_LANES = ["top", "mid", "bot"] as const;
/** The pros' kills of each lane by its own laners before 14:00 (#540). */
const [TOP_KILLS = 0, MID_KILLS = 0, BOT_KILLS = 0] = plays.laneKills;
const LANE_KILLS = { top: TOP_KILLS, mid: MID_KILLS, bot: BOT_KILLS } as const;
/**
 * Chance, per 10,000, that a won lane contest ends in a kill: the calendar's in
 * the bot lane, and in a duel as much less as the pros' tops and mids kill
 * alone (#540). A duel also moves with the winner's kind, as often as the pros
 * of that kind score: a tank rarely finishes his laner (plan 08, #326).
 */
const soloKill = (state: MatchState, winner: Side, lane: Lane, base: number) =>
	lane === "bot"
		? base
		: idiv(
				base *
					LANE_KILLS[lane] *
					killFactor(lane, state.context[winner].kinds[lane]),
				LANE_KILLS.bot * 1000,
			);

/**
 * Plates the winner of a lane takes, out of the pressure gold it earned: one
 * for each 120, while the loser's next tower of the lane has plates left. In
 * 26.01 the three lane towers have 5 each (V10).
 */
function plates(state: MatchState, winner: Side, lane: Lane, gold: number) {
	const lost = state[other(winner)];
	const left = platesLeft(lost.towers, lost.plates, lane);
	const earned = idiv(gold, PLATE_GOLD);
	return earned < left ? earned : left;
}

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
const laneContest = (lane: Lane, id: number, calendar: Calendar): Contest => ({
	id,
	due: (state) => calendar.lane(state, lane),
	// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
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
		// bot lane, #410) and someone of the winner's lane. Before
		// `laneKillsFrom` the roll is still taken, so no other draw moves.
		const finished =
			roll(rng, soloKill(state, winner, lane, calendar.soloKill(state))) &&
			state.minute >= calendar.laneKillsFrom;
		const victim =
			finished &&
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
		const pressure = laneGold(state, winner, lane, at);
		const taken = calendar.plates ? plates(state, winner, lane, pressure) : 0;
		return [
			{
				kind: "lane",
				side: winner,
				zone: `lane-${lane}`,
				second,
				kills,
				gold: gold(state, winner, kills, duo, pressure),
				...(taken > 0 ? { plates: paid(winner, taken) } : {}),
				...outcome(result, winner),
			},
		];
	},
});

/**
 * A jungler ganks a lane; if it fails, the laners turn it around. The
 * calendar says which minutes have one and in which lane (plan 45, E1).
 */
const gank = (calendar: Calendar): Contest => ({
	id: CONTEST_IDS.gank,
	due: (state) => calendar.gank(state) !== null,
	resolve(state, rng, second) {
		const at = gameSecond(state.minute, second);
		const scheduled = calendar.gank(state);
		// The spells of the lane it hits count (#374), so the edge needs the
		// lane, the draw after the winner's: read ahead on a copy, every draw
		// stays where it was (C1). The lane is still drawn when the calendar
		// sets it, so the stream keeps its draws.
		const ahead = rng.clone();
		roll(ahead, 0);
		const drawn = pick(ahead, GANK_LANES);
		const lane = scheduled === "draw" || scheduled === null ? drawn : scheduled;
		const result = edge(state, "jungle", planCauses(state, "gank"), lane, at);
		const winner: Side = roll(rng, result.blue) ? "blue" : "red";
		pick(rng, GANK_LANES);
		const mine = aliveRoles(state, winner, at);
		const slot = { contest: CONTEST_IDS.gank, event: 0, kill: 0 };
		// A kill needs the winner's jungler and a living enemy laner (#1567).
		const loser = other(winner);
		const victim = mine.includes("jungle")
			? gankVictim(state, lane, slot, aliveRoles(state, loser, at))
			: undefined;
		// The calendar's rate is raised for this last roll (`GANK_BOOST`, #1577).
		if (scheduled !== "draw" && !roll(rng, gankGoesOn(state, loser, victim)))
			return [];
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
				...withMarks(
					outcome(result, winner),
					lowMobility(state, loser, victim),
				),
			},
		];
	},
});

/** The lane contests and the gank on `calendar`. */
export const laneContests = (calendar: Calendar): readonly Contest[] => [
	laneContest("top", CONTEST_IDS.laneTop, calendar),
	laneContest("mid", CONTEST_IDS.laneMid, calendar),
	laneContest("bot", CONTEST_IDS.laneBot, calendar),
	gank(calendar),
];

export const LANE_CONTESTS: readonly Contest[] = laneContests(VARIABLE);
