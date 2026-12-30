import type { MatchEvent, Role, Side } from "@rift-legends/contracts";
import plays from "../../content/real/pro-plays.json";
import { idiv } from "../../math/int";
import { CONTEST_IDS } from "../../rng/scopes";
import { attribute } from "../attribution/attribute";
import { invadeVictim } from "../attribution/victim";
import { killGold } from "../bounty";
import { planCause, plannedChance } from "../initiative";
import { pitTimers } from "../pits";
import { aliveRoles, gameSecond } from "../player-state";
import { type MatchState, other } from "../state";
import { type Contest, roll } from "./contest";
import { type Edge, edge, outcome } from "./edge";
import { visionCause } from "./hunt";
import { kill } from "./lane";

// Invades of plan 45, E5 (#1399; user, 13-12): a side goes into the other's
// jungle and kills one player there, alone in its moment. At level 1 in
// minutes 1 and 2, as often as the pros die at level 1; from 2:00 to 14:00,
// at the pros' rate of lone kills in the victim's own jungle in each minute
// (`pro-plays.json`, `invades`). Only plays with a kill are events, and the
// invading jungler has to be up. The kills of the early fights in a jungle
// count for K69 on their own.

/** Minutes 1 and 2 (0:00 to 2:00) are the level-1 ones. */
const LEVEL_ONE_UNTIL = 2;
/** The last minute with invades: 13:00 to 14:00. */
const LAST_MINUTE = 14;

const { minutes, level1 } = plays.invades;
const GAMES = Object.values(plays.games).reduce((sum, n) => sum + n, 0);

/**
 * Chance, per 10,000, of a level-1 invade in minute 1 and in minute 2: half of
 * the pros' games with a level-1 death in the first, and the second so that
 * one of the two has it in the pros' share of games (4.5 %).
 */
const LEVEL_ONE = (() => {
	const games = idiv(level1.games * 10_000, GAMES);
	const first = idiv(games, 2);
	return [first, idiv((games - first) * 10_000, 10_000 - first)] as const;
})();

/**
 * The middle of the junglers' skirmishing among the real starters (71.5): a
 * jungler there invades at the pros' rate (V19).
 */
const SKIRMISHING_CENTRE = 72;
/** What each point of a jungler's skirmishing adds to the rate, per 10,000 of it. */
const PER_POINT = 50;
/** What each team's tempo adds to it, per 10,000 of it, as for the ganks. */
const TEMPO = { slow: -1000, balanced: 0, fast: 1000 } as const;

/** What a side's jungler and plan add to the rate, per 10,000 of it. */
const drive = (state: MatchState, side: Side) => {
	const { skirmishing, strategy } = state.context[side];
	return (
		(skirmishing.jungle - SKIRMISHING_CENTRE) * PER_POINT +
		TEMPO[strategy.tempo]
	);
};

/** The pros' chance, per 10,000, of an invade in the current minute. */
function baseChance(minute: number) {
	if (minute <= LEVEL_ONE_UNTIL) return LEVEL_ONE[minute - 1] ?? 0;
	return idiv((minutes[minute - LEVEL_ONE_UNTIL - 1] ?? 0) * 10_000, GAMES);
}

/** The chance, per 10,000, of an invade in the current minute. */
function invadeChance(state: MatchState) {
	const scale = 10_000 + drive(state, "blue") + drive(state, "red");
	const chance = plannedChance(
		state,
		"invade",
		idiv(baseChance(state.minute) * (scale < 0 ? 0 : scale), 10_000),
	);
	return chance > 10_000 ? 10_000 : chance;
}

/** What each side brings to an invade on top of its profile (V19, #355). */
const invadeCauses = (state: MatchState, side: Side) => [
	visionCause(state, side),
	...planCause(state, side, "invade"),
];

/**
 * Who wins an invade, for blue: the jungle contest (the junglers, their
 * skirmishing, the early tempo and the game plans), with each side's vision against being
 * caught in its own jungle (V19).
 */
export const invadeOdds = (state: MatchState, at: number): Edge =>
	edge(
		state,
		"jungle",
		{ blue: invadeCauses(state, "blue"), red: invadeCauses(state, "red") },
		undefined,
		at,
	);

/**
 * The quadrant of the invaded side's jungle where `victim` falls: top and bot
 * on their side of the map, the rest toward the next objective.
 */
function zoneOf(
	state: MatchState,
	victim: Role,
	side: Side,
): MatchEvent["zone"] {
	if (victim === "top") return `jungle-${side}-top`;
	if (victim === "bot" || victim === "support") return `jungle-${side}-bot`;
	const { dragon, baron } = pitTimers(state);
	return `jungle-${side}-${dragon.at <= baron.at ? "bot" : "top"}`;
}

export const INVADE_CONTEST: Contest = {
	id: CONTEST_IDS.invade,
	due: (state) => state.minute >= 1 && state.minute <= LAST_MINUTE,
	resolve(state, rng, second) {
		if (!roll(rng, invadeChance(state))) return [];
		const at = gameSecond(state.minute, second);
		const result = invadeOdds(state, at);
		const invader: Side = roll(rng, result.blue) ? "blue" : "red";
		const invaded = other(invader);
		const invaders = aliveRoles(state, invader, at);
		// The invading jungler has to be up (D3, user 13-12).
		if (!invaders.includes("jungle")) return [];
		const slot = { contest: CONTEST_IDS.invade, event: 0, kill: 0 };
		const victim = invadeVictim(
			state,
			slot,
			aliveRoles(state, invaded, at),
			state.minute <= LEVEL_ONE_UNTIL,
		);
		if (victim === undefined) return [];
		const { killer, assists } = attribute(
			state,
			invader,
			{ kind: "invade" },
			slot,
			invaders,
		);
		const { economy } = state.context.rules;
		const kills = [kill(state, invader, killer, victim, assists)];
		return [
			{
				kind: "invade",
				side: invader,
				zone: zoneOf(state, victim, invaded),
				second,
				kills,
				gold: { blue: 0, red: 0, [invader]: killGold(kills, economy) },
				...outcome(result, invader),
			},
		];
	},
};
