import { ROLES, type Role, type Side } from "@rift-legends/contracts";
import { type Fixed, mul } from "../../math";
import type { MatchCause, MatchCauseKey } from "../cause-keys";
import { drakePoints } from "../drakes";
import { earlyFade } from "../early-fade";
import { spreeBounty } from "../events";
import { formIn } from "../form";
import { priorityPoints } from "../lane-pressure";
import {
	inhibitorsDown,
	nexusTowersDown,
	rebuiltNexusTowers,
} from "../map-state";
import {
	type LivingMental,
	livingMental,
	type Struggle,
	struggledIn,
	struggles,
} from "../mental-players";
import { gameSecond } from "../player-state";
import {
	downOf,
	numbersPoints,
	presenceOf,
	smallFight,
	upAt,
	type Weights,
	weightsOf,
} from "../presence";
import { type CONTESTS, liveCauses, shareOf, staticCauses } from "../profile";
import { joined, spellsIn } from "../spells";
import { spikesIn } from "../spikes";
import type { Lane, MatchState } from "../state";
import { ultimatesIn } from "../ultimates";
import { chance } from "./chance";
import { goldLead } from "./gold";
import { type Resources, used } from "./resources";

type Contest = (typeof CONTESTS)[number];

/**
 * Points per rival nexus tower or inhibitor down: once a base is open the
 * side that opened it decides the game, so equal tower trades end with the
 * leader ahead in gold too (K16).
 */
const STRUCTURE_POINTS = 9_000_000;
/**
 * Share, in percent, a rebuilt nexus tower still counts of a fallen one: back
 * at 40 % of its health, it falls again soon (#883, #904; for K16 and K4).
 */
const REBUILT_PERCENT = 80;
/** Share of those points a fight counts for the side that opened the base (#530). */
const FIGHT_STRUCTURE_PERCENT = 160;
/** Points of each buff in the contests it helps. Balance constants. */
const BUFF_POINTS: Record<
	"herald" | "baron" | "elder",
	Partial<Record<Contest, number>>
> = {
	herald: { siege: 80_000 },
	baron: { siege: 150_000, fight: 80_000, objective: 50_000 },
	elder: { fight: 200_000, siege: 200_000, objective: 100_000 },
};
/** Calibrates the probability curve to game outcomes (K4). */
const EDGE_SCALE = 1550 as Fixed;
const RISK_SCALE = { safe: 18_000, balanced: 10_000, risky: 2000 } as const;
const AGGRESSION_SCALE = 28;
const SPREE_POINTS = 500;
const XP_POINTS = 20;
export const MID_GAME = 14;
const LATE_GAME = 26;

/**
 * The phase of the minute being played, on the clock of the game: simulation
 * minute 1 is played from 0:00, so the mid game starts at 14:00 in minute 15
 * and the late one at 26:00 in minute 27 (#1905).
 */
export const phaseOf = ({ minute }: Pick<MatchState, "minute">) => {
	const elapsed = minute - 1;
	return elapsed < MID_GAME ? "early" : elapsed < LATE_GAME ? "mid" : "late";
};

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
function strength(
	state: MatchState,
	side: Side,
	contest: Contest,
	weights: Weights,
	up: readonly Role[],
	/** Composure, experience, resilience and focus of the living (#767). */
	mind: LivingMental,
	/** Second of the game the contest is played at. */
	at: number,
	lane?: Lane,
	/** A fight with 3 or fewer up on the shorter side (#908). */
	small = false,
) {
	const { profile } = state.context[side];
	const phase = phaseOf(state);
	const byKey = new Map<MatchCauseKey, number>();
	const add = (key: MatchCauseKey, points: number) =>
		byKey.set(key, (byKey.get(key) ?? 0) + points);
	// The draft's factors stay as they are; the players' attributes count only
	// the ones that are up (plan 08, #529).
	for (const part of [profile.contests[contest], profile.phases[phase]]) {
		for (const { key, points } of staticCauses(part)) add(key, points);
	}
	const live = (part: Contest | typeof phase) =>
		liveCauses(profile, part, weights, up, small);
	for (const part of [contest, phase] as const) {
		for (const { key, points } of live(part)) add(key, points);
	}
	const { form, mental } = state.context[side];
	add("form", formIn(form, weights, up));
	for (const scored of [mental?.general, mental?.byContest[contest]]) {
		for (const { key, points } of scored?.causes ?? []) add(key, points);
	}
	for (const { key, points } of mind.causes) add(key, points);
	// Priority of the lanes, to move before 14:00 (#907).
	const priority =
		phase === "early" ? priorityPoints(state, side, contest, weights, up) : 0;
	if (priority > 0) add("lanePressure", priority);
	const players = state.context[side].players;
	const involved =
		contest === "lane" && lane
			? lane === "bot"
				? (["bot", "support"] as const)
				: [lane]
			: contest === "jungle"
				? (["jungle"] as const)
				: ROLES;
	for (const role of involved) {
		const streak = state.plays.streaks.get(players[role]) ?? 0;
		const bounty = spreeBounty(streak);
		if (bounty > 0) {
			add("killingSpree", SPREE_POINTS * (streak < 8 ? streak - 2 : 6));
			add("shutdownRisk", -bounty);
		}
	}
	const own = state[side];
	const rival = state[side === "blue" ? "red" : "blue"];
	// Structures of the rival's base that are open, in hundredths.
	const open =
		(nexusTowersDown(rival, at) + inhibitorsDown(rival, at)) * 100 +
		rebuiltNexusTowers(rival, at) * REBUILT_PERCENT;
	const points = (open * STRUCTURE_POINTS) / 100;
	if (contest === "siege") add("structures", points);
	// The side that has the rival's base open fights with the map behind it.
	else if (contest === "fight")
		add("structures", (points * FIGHT_STRUCTURE_PERCENT) / 100);
	const drakes = drakePoints(state.context.rules.drakes, own.drakes, contest);
	add("dragons", drakes.dragons);
	if (drakes.soul > 0) add("soul", drakes.soul);
	for (const buff of ["herald", "baron", "elder"] as const) {
		if (own.buffs[buff] > state.minute)
			add(buff, BUFF_POINTS[buff][contest] ?? 0);
	}
	return byKey;
}

export interface Edge {
	/** Chance, per 10,000, that blue wins. */
	readonly blue: number;
	/** Why, as blue's edge over red; negative points favour red. */
	readonly causes: readonly MatchCause[];
	/** Who counted for the contest and was down, when anyone was. */
	readonly down?: Record<Side, Role[]>;
	/** Who took part and struggled with his mental, when anyone did (#767). */
	readonly struggled?: Record<Side, Struggle[]>;
	/** Ultimates and spells spent and on cooldown among who took part (#339, #374). */
	readonly spent?: Resources["spent"];
	readonly onCooldown?: Resources["onCooldown"];
}

/**
 * Edge of blue over red in a contest, from the profiles and the state, for
 * the players that are up at `at` (second of the game; the start of the
 * minute by default). A side with no presence in the contest, with nobody up
 * or without the laner of a lane, loses without a roll (plan 08, #529).
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
export function edge(
	state: MatchState,
	contest: Contest,
	/** Points a contest adds on top, by side. */
	extra: Partial<Record<Side, readonly MatchCause[]>> = {},
	lane?: Lane,
	at = gameSecond(state.minute > 0 ? state.minute : 1, 0),
	/** Where a fight is played: the jungle makes it small before 20:00 (#908). */
	zone?: string,
): Edge {
	const weights = weightsOf(state.context.rules, contest, lane);
	const up = upAt(state, at);
	const present = {
		blue: presenceOf(weights, up.blue),
		red: presenceOf(weights, up.red),
	};
	const counted = ROLES.filter((role) => weights[role] > 0);
	const missing = {
		blue: downOf(up.blue).filter((role) => counted.includes(role)),
		red: downOf(up.red).filter((role) => counted.includes(role)),
	};
	const down =
		missing.blue.length + missing.red.length > 0 ? missing : undefined;
	if (present.blue === 0 || present.red === 0) {
		const none = present.blue === present.red;
		const points = numbersPoints(contest, present.blue, present.red);
		return {
			blue: none ? 5000 : present.blue === 0 ? 0 : 10_000,
			causes: none ? [] : [{ key: "numbers", points }],
			...(down ? { down } : {}),
		};
	}
	const minds = {
		blue: livingMental(state.context.blue.mental, weights, up.blue),
		red: livingMental(state.context.red.mental, weights, up.red),
	};
	const small = smallFight(contest, up, at, zone);
	const strengthOf = (side: Side) =>
		strength(
			state,
			side,
			contest,
			weights,
			up[side],
			minds[side],
			at,
			lane,
			small,
		);
	const blue = strengthOf("blue");
	const red = strengthOf("red");
	// Communication counts in the contest and in the phase it is played in (#768).
	const share = (shareOf(contest, "communication") +
		shareOf(phaseOf(state), "communication")) as Fixed;
	const struggledOf = (side: Side) =>
		struggles(
			minds[side],
			state.context[side].profile.players,
			share,
			weights,
			up[side],
		);
	const struggled = struggledIn(struggledOf("blue"), struggledOf("red"));
	for (const [side, map] of [
		["blue", blue],
		["red", red],
	] as const) {
		for (const bonus of extra[side] ?? [])
			map.set(bonus.key, (map.get(bonus.key) ?? 0) + bonus.points);
	}
	const causes: MatchCause[] = [];
	for (const key of new Set([...blue.keys(), ...red.keys()])) {
		const points = (blue.get(key) ?? 0) - (red.get(key) ?? 0);
		if (points !== 0) causes.push({ key, points });
	}
	// Both compositions, already a margin and under their cap (#350, #351).
	if (contest !== "lane" && contest !== "jungle") {
		causes.push(...state.context.composition[contest][phaseOf(state)]);
	}
	const gold = goldLead(state.blue.paid, state.red.paid, state.context.rules);
	const experience =
		contest === "lane" && lane ? state.plays.laneExperience[lane] : 0;
	if (experience !== 0)
		causes.push({ key: "soloExperience", points: experience * XP_POINTS });
	if (gold !== 0) causes.push({ key: "gold", points: gold });
	causes.push(...earlyFade(state));
	const numbers = numbersPoints(contest, present.blue, present.red);
	if (numbers !== 0) causes.push({ key: "numbers", points: numbers });
	// A state of the moment, like the players up: counted once, before the risk.
	const ultimates = ultimatesIn(state, contest, weights, up, at);
	if (ultimates.points !== 0) {
		causes.push({ key: "ultimates", points: ultimates.points });
	}
	const spells = spellsIn(state, contest, weights, up, at, lane);
	causes.push(...spells.causes, ...spikesIn(state, contest, weights, up));
	const total = causes.reduce((sum, c) => sum + c.points, 0);
	// Both teams affect how decisive the contest is, independently of who leads.
	const risk = (side: Side) => {
		const { aggression, strategy } = state.context[side];
		return RISK_SCALE[strategy.risk] + (50 - aggression) * AGGRESSION_SCALE;
	};
	const scale = (risk("blue") + risk("red")) / 2;
	const adjusted = mul(total as Fixed, scale as Fixed);
	const adjustment = adjusted - total;
	if (adjustment !== 0) causes.push({ key: "risk", points: adjustment });
	return {
		blue: chance(mul(adjusted, EDGE_SCALE)),
		causes,
		...(down ? { down } : {}),
		...(struggled ? { struggled } : {}),
		...used({
			spent: joined(ultimates.spent, spells.spent),
			onCooldown: joined(ultimates.onCooldown, spells.onCooldown),
		}),
	};
}

/** The winner's chance and causes, seen from the winner. */
export function outcome(result: Edge, winner: Side) {
	const flip = winner === "blue" ? 1 : -1;
	return {
		chance: winner === "blue" ? result.blue : 10000 - result.blue,
		causes: result.causes.map((c) => ({ key: c.key, points: c.points * flip })),
		...(result.down ? { down: result.down } : {}),
		...(result.struggled ? { struggled: result.struggled } : {}),
		...used(result),
	};
}
