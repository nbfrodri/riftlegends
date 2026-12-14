import type { Role, Side } from "@rift-legends/contracts";
import plays from "../../content/real/pro-plays.json";
import { idiv } from "../../math/int";
import { weighted } from "../../rng/helpers";
import { CONTEST_IDS } from "../../rng/scopes";
import { attribute } from "../attribution/attribute";
import {
	laneMobility,
	lowMobility,
	marked,
} from "../attribution/champion-weights";
import { diveVictim } from "../attribution/victim";
import { LANES, type Lane } from "../map-state";
import { aliveRoles, gameSecond } from "../player-state";
import { playerPoints } from "../presence";
import { type MatchState, other } from "../state";
import { type Contest, roll } from "./contest";
import { type Edge, edge, MID_GAME, outcome } from "./edge";
import { kill } from "./lane";

// Dives of plan 45, E4 (#1398): from 2:00 a side goes under a standing outer
// or inner tower of the other to kill one of its laners, without its jungler
// and outside a fight (user, 11-12: the pros' ganks and fights under a tower
// are marked on those plays instead). The defender can deny it and kill the
// diver. Rate and outcomes are the pros' (`pro-plays.json`, `dives`).

/** The first minute with dives: 2:00 to 3:00. */
const FIRST_MINUTE = 3;
/** The outer and inner towers make a dive. */
const INNER = 2;
/**
 * Points of the tower for the defender. Set so that the attacker kills in
 * about as many dives as the pros (89.7 %, K68), measured on the real pool
 * over many seeds. A balance constant.
 */
const TURRET_POINTS = 3_800_000;
/**
 * What the diver brings: a whole lane of players more, worth what `numbers`
 * gives a player up, under its own cause (`numbers` is for players down, #529).
 */
const DIVER_POINTS = playerPoints("lane", 10_000);

const { rate, outcomes } = plays.dives;
const [won = 0, traded = 0] = outcomes;
/** Of the dives the attacker wins, the share where a diver dies too, per 10,000. */
const TRADE_SHARE = idiv(traded * 10_000, won + traded);

/**
 * Chance, per 10,000, that the attacker's jungler, if up, helps in a dive the
 * attacker wins, before and from 14:00 (user, 12-12), from the 1,721
 * timelines: before, the pros' share of dive kills off a gank with him (12 %;
 * the ganks marked under a tower carry the rest of his part); from 14:00, of
 * dive kills outside a fight (66.8 %). He is never the killer or the victim.
 */
const JUNGLER_HELP = [1_200, 6_680] as const;

/** The laners of each lane: the ADC and the support share the bot lane. */
const LANERS: Readonly<Record<Lane, readonly Role[]>> = {
	top: ["top"],
	mid: ["mid"],
	bot: ["bot", "support"],
};

/**
 * Chance, per 10,000, of a dive in one minute of one lane with the
 * defender's outer or inner tower up, at second `at`: the pros' rate before
 * or from 14:00.
 */
function laneRate(at: number) {
	const [dives = 0, seconds = 0] = rate[at < MID_GAME * 60 ? 0 : 1] ?? [];
	return seconds > 0 ? idiv(dives * 60 * 10_000, seconds) : 0;
}

/** The lanes where `side` has its outer or inner tower up. */
const towerLanes = (state: MatchState, side: Side) =>
	LANES.filter((lane) => state[side].towers[lane] < INNER);

/** Who of the attackers can dive: everyone up but the jungler. */
const diversOf = (state: MatchState, side: Side, at: number) =>
	aliveRoles(state, side, at).filter((role) => role !== "jungle");

/** The lane's edge, for blue, with the diver's numbers against the tower (V18). */
function diveEdge(
	state: MatchState,
	attacker: Side,
	lane: Lane,
	at: number,
): Edge {
	return edge(
		state,
		"lane",
		{
			[attacker]: [{ key: "diver", points: DIVER_POINTS }],
			[other(attacker)]: [{ key: "turret", points: TURRET_POINTS }],
		},
		lane,
		at,
	);
}

/** The attacker's chance, per 10,000, to win a dive of `lane`, and why. */
export const diveOdds = (
	state: MatchState,
	attacker: Side,
	lane: Lane,
	at: number,
) => outcome(diveEdge(state, attacker, lane, at), attacker);

/** The lanes a dive can go to: a defender's tower and laner up in it. */
function targets(state: MatchState, defender: Side, at: number) {
	const up = aliveRoles(state, defender, at);
	return towerLanes(state, defender).filter((lane) =>
		LANERS[lane].some((role) => up.includes(role)),
	);
}

/**
 * Weight of each lane of `open` to be dived: the mean weight of the
 * defender's laners up in it by their mobility, as the pros' deaths under
 * their tower per pick (#1548).
 */
const diveWeights = (
	state: MatchState,
	defender: Side,
	open: readonly Lane[],
	at: number,
) => {
	const up = aliveRoles(state, defender, at);
	return open.map((lane) =>
		laneMobility(
			state,
			"dive",
			LANERS[lane]
				.filter((role) => up.includes(role))
				.map((role) => [defender, role] as const),
		),
	);
};

export const DIVE_CONTEST: Contest = {
	id: CONTEST_IDS.dive,
	due: (state) => state.minute >= FIRST_MINUTE,
	resolve(state, rng, second) {
		const at = gameSecond(state.minute, second);
		const lanes =
			towerLanes(state, "blue").length + towerLanes(state, "red").length;
		if (!roll(rng, laneRate(at) * lanes)) return [];
		const fight = edge(state, "fight", {}, undefined, at);
		const attacker: Side = roll(rng, fight.blue) ? "blue" : "red";
		const defender = other(attacker);
		const open = targets(state, defender, at);
		const divers = diversOf(state, attacker, at);
		// A dive needs a defender's tower and laner up, and someone to dive.
		if (open.length === 0 || divers.length === 0) return [];
		const lane = open[
			weighted(rng, diveWeights(state, defender, open, at))
		] as Lane;
		const slot = { contest: CONTEST_IDS.dive, event: 0, kill: 0 };
		const victim = diveVictim(
			state,
			defender,
			lane,
			slot,
			aliveRoles(state, defender, at),
		);
		if (victim === undefined) return [];
		const { killer: diver, assists } = attribute(
			state,
			attacker,
			{ kind: "hunt" },
			slot,
			divers,
		);
		const result = diveEdge(state, attacker, lane, at);
		const won = roll(
			rng,
			attacker === "blue" ? result.blue : 10_000 - result.blue,
		);
		// A diver dies when the defender denies the dive, and in some won ones.
		const diverDies = !won || roll(rng, TRADE_SHARE);
		const winner = won ? attacker : defender;
		// The last roll of the stream, so it moves no other draw.
		const helps =
			won &&
			aliveRoles(state, attacker, at).includes("jungle") &&
			roll(rng, JUNGLER_HELP[at < MID_GAME * 60 ? 0 : 1]);
		const helpers: Role[] = helps ? [...assists, "jungle"] : [...assists];
		// In a traded dive the diver falls a second after his kill, to a
		// defender still up: never to the victim, who is down by then (#528).
		// With nobody else up, the diver gets away.
		const avengers = aliveRoles(state, defender, at).filter(
			(role) => role !== victim,
		);
		const avenger =
			won && diverDies && avengers.length > 0
				? attribute(
						state,
						defender,
						{ kind: "hunt" },
						{ ...slot, kill: 1 },
						avengers,
					)
				: undefined;
		const dies = diverDies && (!won || avenger !== undefined);
		const { kill: killGold, assist } = state.context.rules.economy;
		const gold = { blue: 0, red: 0 };
		// The avenger's kill pays his assistants' bag too (review of #1557).
		if (dies) gold[defender] += avenger ? killGold + assist : killGold;
		if (won) gold[attacker] += killGold + assist;
		return [
			{
				kind: "dive",
				side: winner,
				initiator: attacker,
				zone: `lane-${lane}`,
				tier: (state[defender].towers[lane] + 1) as 1 | 2,
				second,
				kills: [
					...(won ? [kill(state, attacker, diver, victim, helpers)] : []),
					...(dies && avenger
						? [
								{
									...kill(
										state,
										defender,
										avenger.killer,
										diver,
										avenger.assists,
									),
									fightSecond: 1,
								},
							]
						: []),
					...(dies && !won ? [kill(state, defender, victim, diver, [])] : []),
				],
				gold,
				...marked(
					outcome(result, winner),
					won ? lowMobility(state, defender, victim) : [],
				),
			},
		];
	},
};
