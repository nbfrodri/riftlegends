import type { Role, Side } from "@rift-legends/contracts";
import plays from "../../content/real/pro-plays.json";
import { idiv } from "../../math/int";
import { pick } from "../../rng/helpers";
import { CONTEST_IDS } from "../../rng/scopes";
import { attribute } from "../attribution/attribute";
import {
	lowMobility,
	TOWER_LEAST,
	TOWER_MOST,
	towerWeight,
	withMarks,
} from "../attribution/champion-weights";
import { BOT_LANE_DEATHS, laneVictim } from "../attribution/victim";
import { plannedChance, startChance } from "../initiative";
import { LANERS, LANES, type Lane, towersDownAt } from "../map-state";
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

/**
 * Chance, per 10,000, of a dive in one minute of one lane with the
 * defender's outer or inner tower up, at second `at`: the pros' rate before
 * or from 14:00.
 */
function laneRate(at: number) {
	const [dives = 0, seconds = 0] = rate[at < MID_GAME * 60 ? 0 : 1] ?? [];
	return seconds > 0 ? idiv(dives * 60 * 10_000, seconds) : 0;
}

/**
 * The lanes where `side` has its outer or inner tower up at second `at`: a
 * dive resolves after the structures of its minute, and a tower that falls
 * later in it still stands (#1570).
 */
const towerLanes = (state: MatchState, side: Side, at: number) =>
	LANES.filter((lane) => towersDownAt(state[side], lane, at) < INNER);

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
	return towerLanes(state, defender, at).filter((lane) =>
		LANERS[lane].some((role) => up.includes(role)),
	);
}

const ONE = 10_000;

/** A laner's chance, per 1,000,000, to be drawn in a dive: a third of a lane, the bot's by their pro deaths. */
const DRAWN: Readonly<Record<Role, number>> = (() => {
	const { bot, support } = BOT_LANE_DEATHS;
	const third = 1_000_000 / 3;
	return {
		top: idiv(1_000_000, 3),
		jungle: 0,
		mid: idiv(1_000_000, 3),
		bot: idiv(bot * third, bot + support),
		support: idiv(support * third, bot + support),
	};
})();

/**
 * How much the dive rate goes up, per 10,000: the most a victim's weight can
 * be over his team's, so that `diveGoesOn` never passes 10,000.
 */
export const DIVE_BOOST = idiv(TOWER_MOST * ONE, TOWER_LEAST);

/**
 * The tower weight of `defender`'s laners, per 10,000, each by his chance to
 * be drawn in a dive: from its draft, never from the game.
 */
function teamWeight(state: MatchState, defender: Side) {
	const roles = ["top", "mid", "bot", "support"] as const;
	const total = roles.reduce(
		(sum, role) => sum + DRAWN[role] * towerWeight(state, defender, [role]),
		0,
	);
	return idiv(
		total,
		roles.reduce((sum, role) => sum + DRAWN[role], 0),
	);
}

/**
 * Chance, per 10,000, that a dive drawn on `victim` of `defender` goes on:
 * his tower weight against his team's, over `DIVE_BOOST`. Within a team the
 * laners keep the pros' ratio, and against any team the dives total the
 * pros' rate (#1548, user 15-12).
 */
export const diveGoesOn = (state: MatchState, defender: Side, victim: Role) =>
	idiv(
		idiv(
			towerWeight(state, defender, [victim]) * ONE,
			teamWeight(state, defender),
		) * ONE,
		DIVE_BOOST,
	);

export const DIVE_CONTEST: Contest = {
	id: CONTEST_IDS.dive,
	due: (state) => state.minute >= FIRST_MINUTE,
	// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
	resolve(state, rng, second) {
		const at = gameSecond(state.minute, second);
		const lanes =
			towerLanes(state, "blue", at).length +
			towerLanes(state, "red", at).length;
		// The rate goes up by `DIVE_BOOST` and each dive goes on at its
		// victim's weight against his team's (`diveGoesOn`), so that a laner
		// is dived his weight's share and the total stays the pros' (#1548).
		const chance = idiv(laneRate(at) * lanes * DIVE_BOOST, ONE);
		if (!roll(rng, plannedChance(state, "dive", chance))) return [];
		const fight = edge(state, "fight", {}, undefined, at);
		const attacker: Side = roll(rng, startChance(state, "dive", fight.blue))
			? "blue"
			: "red";
		const defender = other(attacker);
		const open = targets(state, defender, at);
		const divers = diversOf(state, attacker, at);
		// A dive needs a defender's tower and laner up, and someone to dive.
		if (open.length === 0 || divers.length === 0) return [];
		const lane = pick(rng, open);
		const slot = { contest: CONTEST_IDS.dive, event: 0, kill: 0 };
		const victim = laneVictim(
			state,
			lane,
			slot,
			aliveRoles(state, defender, at),
		);
		if (victim === undefined) return [];
		if (!roll(rng, diveGoesOn(state, defender, victim))) return [];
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
				tier: (towersDownAt(state[defender], lane, at) + 1) as 1 | 2,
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
				...withMarks(
					outcome(result, winner),
					won ? lowMobility(state, defender, victim) : [],
				),
			},
		];
	},
};
