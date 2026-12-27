import type { MatchEvent, Role, Side } from "@rift-legends/contracts";
import { max } from "../math";
import { idiv, roundHalfEven } from "../math/int";
import { LANES, type Lane } from "./map-state";
import { aliveRoles, gameSecond } from "./player-state";
import type { Weights } from "./presence";
import { weightsOf } from "./presence";
import type { Contest } from "./profile";
import type { MatchState } from "./state";

// Lane pressure of plan 34 (#907): it turns a won lane into gold and into
// priority to move before 14:00. It draws nothing.

/** Who won the last contest of each lane; nobody before its first. */
export type LanePriority = Readonly<Record<Lane, Side | null>>;

export const NO_PRIORITY: LanePriority = { top: null, mid: null, bot: null };

/**
 * Second of the game of the last event in each lane, of any kind: its laners
 * were in it. A roamer seen in his lane since he left it does not roam
 * (plan 45, E6, #1539).
 */
export type LaneSeen = Readonly<Record<Lane, number>>;

export const NEVER_SEEN: LaneSeen = { top: 0, mid: 0, bot: 0 };

/**
 * Gold of a won lane contest at a pressure of 50, apart from its kill: farm and
 * pressure. The plates pay their own (#2028). Set so that the median pressure of the real players (72)
 * earns the 150 a won lane paid before #907, and the economy of K7 and K16
 * stays as it was. A balance constant.
 */
const LANE_GOLD = 62;
/**
 * Gold each point of the winner's pressure above 50 adds, or takes below: a
 * mid at 80 has about 330 more gold at minute 14 than at 40 (K31).
 */
const LANE_GOLD_PER_POINT = 4;
/**
 * Points of the cause `lanePressure` per point of pressure of a laner with
 * priority, at a weight of 10,000 in the contest. With every lane, laners at
 * 72 add 8 to 10 pp to a gank or a dragon. A balance constant (K31).
 */
const PRIORITY_POINTS_PER_POINT = 20_000;
/** The contests the priority of the lanes helps: ganks, dragons and grubs. */
const PRIORITY_CONTESTS: ReadonlySet<Contest> = new Set([
	"jungle",
	"objective",
]);

const LANE_ROLES: Readonly<Record<Lane, readonly Role[]>> = {
	top: ["top"],
	mid: ["mid"],
	bot: ["bot", "support"],
};
const LANE_OF_ZONE: Readonly<Partial<Record<MatchEvent["zone"], Lane>>> = {
	"lane-top": "top",
	"lane-mid": "mid",
	"lane-bot": "bot",
};

/** The priority after `event`: a lane contest gives its lane to its winner. */
export function markPriority(
	priority: LanePriority,
	event: Pick<MatchEvent, "kind" | "zone" | "side">,
): LanePriority {
	const lane = event.kind === "lane" ? LANE_OF_ZONE[event.zone] : undefined;
	return lane ? { ...priority, [lane]: event.side } : priority;
}

/** When each lane was last seen after `event`. */
export function markLaneSeen(
	seen: LaneSeen,
	event: Pick<MatchEvent, "zone" | "minute" | "second">,
): LaneSeen {
	const lane = LANE_OF_ZONE[event.zone];
	return lane
		? { ...seen, [lane]: gameSecond(event.minute, event.second) }
		: seen;
}

/**
 * Gold `side` earns for winning a contest of `lane` at second `at`, apart from
 * its kill: `LANE_GOLD + (pressure − 50) × LANE_GOLD_PER_POINT`, never
 * negative. The pressure is that of its laners up, weighted by their weight in
 * the lane (in bot, the ADC's 6,000 and the support's 4,000).
 */
export function laneGold(
	state: MatchState,
	side: Side,
	lane: Lane,
	at: number,
): number {
	const weights = weightsOf(state.context.rules, "lane", lane);
	const { lanePressure } = state.context[side];
	let weight = 0;
	let points = 0;
	for (const role of aliveRoles(state, side, at)) {
		weight += weights[role];
		points += weights[role] * lanePressure[role];
	}
	if (weight === 0) return LANE_GOLD;
	const extra = roundHalfEven(
		(points - 50 * weight) * LANE_GOLD_PER_POINT,
		weight,
	);
	return max(0, LANE_GOLD + extra);
}

/**
 * Points of the cause `lanePressure` for `side` in an early contest: in ganks,
 * dragons and grubs, each of its laners up in a lane it has the priority of
 * adds his pressure, by his weight in the contest. Never negative, so more
 * pressure or one more player up never lowers a side's chance (D5).
 */
export function priorityPoints(
	state: MatchState,
	side: Side,
	contest: Contest,
	weights: Weights,
	up: readonly Role[],
): number {
	if (!PRIORITY_CONTESTS.has(contest)) return 0;
	const { lanePressure } = state.context[side];
	let points = 0;
	for (const lane of LANES) {
		if (state.priority[lane] !== side) continue;
		for (const role of LANE_ROLES[lane]) {
			if (up.includes(role)) points += weights[role] * lanePressure[role];
		}
	}
	return idiv(points * PRIORITY_POINTS_PER_POINT, 10_000);
}
