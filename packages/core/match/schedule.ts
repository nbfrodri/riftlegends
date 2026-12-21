import type { Side } from "@rift-legends/contracts";
import { idiv } from "../math/int";
import { int, weighted } from "../rng/helpers";
import { CONTEST_IDS, SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import { laneMobility } from "./attribution/champion-weights";
import { roll } from "./contests/contest";
import { plannedChance } from "./initiative";
import { LANERS, LANES, type Lane } from "./map-state";
import { chanceWithin } from "./minute-chance";
import { gameSecond } from "./player-state";
import type { MatchState } from "./state";

// The calendar of plan 45, E1 (#1395): which minutes have a gank and in which
// lane, the minute of each lane in each span, and the minutes the grubs are
// contested in. Each draws from a stream of its own (49, 50 and 51), so the
// contests keep theirs. Every draw reads only the seed and what the teams
// bring, never what happened: a contest due at the start of a minute is still
// due when it resolves.

/** First minute of each span of three in which every lane fights once. */
export const SPANS = [2, 5, 8, 11] as const;

/**
 * Chance, per 10,000, of a gank in each minute from 3 to 14 before what the
 * teams bring. Set so that the real pool has the pro gank kills (K65: 1.90 a
 * game, E0). A balance constant.
 */
const GANK_CHANCE = 1100;
/**
 * What each point of a jungler's skirmishing and lane pressure above 50 adds
 * to that chance, per 10,000 of it: 50 is half a percent of the chance.
 */
const GANK_PER_POINT = { skirmishing: 50, lanePressure: 50 } as const;
/** What each team's tempo adds to it, per 10,000 of it. */
const GANK_TEMPO = { slow: -1000, balanced: 0, fast: 1000 } as const;
const GANK_LANES = ["top", "mid", "bot"] as const;
/**
 * Chance, per 10,000, that the grubs are contested in a whole minute they are
 * up; a minute they are up for part of has that of its seconds (#1347). A
 * balance constant (K67; plan 45).
 */
const GRUB_CHANCE = 5000;

/**
 * A lane contest won in a duel ends in a kill this often, per 10,000. On the
 * variable calendar the early dives take their part of the lane kills (E4,
 * user, 12-12): measured over 1,000 seeds per pool, it keeps the real pool's
 * single deaths before 14:00 under K63's ceiling (3.32) and the top's
 * participation P10 inside K6 (1,150 put it out on the real-champions pool).
 */
const SOLO_KILL = { today: 2500, variable: 1300 } as const;
/**
 * Share, per 10,000, of the hunts a laner wins that the dives take (E4, user,
 * 12-12): the dives' kills come from kills a jungler does not score, so the
 * jungle keeps its kill share (K6). The late dives alone take about 560; the
 * rest stands for the early dives the lane solo kills do not cover. Set over
 * 1,000 seeds per pool with the K6, K23, K24, K62, K63, K65, K68 and K16 bands.
 */
const DIVE_HUNTS = 1000;
/** Chance, per 10,000, that the loser of the grubs still takes one (2-1). */
const GRUB_SPLIT = { today: 1500, variable: 2400 } as const;

const stream = (state: MatchState, minute: number, id: number) =>
	createRng(
		deriveSeed(
			state.context.seed,
			SCOPES.match,
			state.context.game,
			minute,
			id,
		),
	);

/** The minute `lane` fights in the span that starts at `from`. */
export function laneMinute(state: MatchState, lane: Lane, from: number) {
	const rng = stream(state, from, CONTEST_IDS.laneSchedule);
	let minute = from;
	for (const each of LANES) {
		const drawn = from + int(rng, 0, 2);
		if (each === lane) minute = drawn;
	}
	return minute;
}

/** The first minute of the span the current minute is in, if any. */
const spanOf = (minute: number) =>
	SPANS.find((from) => minute >= from && minute <= from + 2);

/** What a side's jungler and plan add to the gank chance, per 10,000 of it. */
const drive = (state: MatchState, side: Side) => {
	const { skirmishing, lanePressure, strategy } = state.context[side];
	return (
		(skirmishing.jungle - 50) * GANK_PER_POINT.skirmishing +
		(lanePressure.jungle - 50) * GANK_PER_POINT.lanePressure +
		GANK_TEMPO[strategy.tempo]
	);
};

/** The chance of a gank in a minute, per 10,000, from what the teams bring. */
function gankChance(state: MatchState) {
	const scale = 10_000 + drive(state, "blue") + drive(state, "red");
	const chance = plannedChance(
		state,
		"gank",
		idiv(GANK_CHANCE * (scale < 0 ? 0 : scale), 10_000),
	);
	return chance > 10_000 ? 10_000 : chance;
}

/**
 * Weight of each lane to be ganked: the mean weight of both sides' laners in
 * it by their champions' mobility, as the pros' gank deaths per pick (#1548).
 * Only what the teams bring, never what happened.
 */
const gankWeights = (state: MatchState) =>
	GANK_LANES.map((lane) =>
		laneMobility(
			state,
			"gank",
			(["blue", "red"] as const).flatMap((side) =>
				LANERS[lane].map((role) => [side, role] as const),
			),
		),
	);

/** The lane ganked in the current minute, or null for none. */
export function gankLane(state: MatchState): Lane | null {
	const { minute } = state;
	if (minute < 3 || minute > 14) return null;
	const rng = stream(state, minute, CONTEST_IDS.gankSchedule);
	if (!roll(rng, gankChance(state))) return null;
	return GANK_LANES[weighted(rng, gankWeights(state))] ?? null;
}

/** The chance, per 10,000, that the grubs are contested in the current minute. */
export function grubChance(state: MatchState) {
	const { first, despawn } = state.context.rules.objectives.grub;
	const start = gameSecond(state.minute, 0);
	const from = first > start ? first : start;
	const to = despawn < start + 60 ? despawn : start + 60;
	return from < to ? chanceWithin(GRUB_CHANCE, to - from) : 0;
}

/** Whether the grubs are contested in the current minute, if they are up. */
export const grubContested = (state: MatchState) =>
	roll(
		stream(state, state.minute, CONTEST_IDS.grubSchedule),
		grubChance(state),
	);

/** When the early contests happen and how often a lane duel ends in a kill. */
export interface Calendar {
	readonly lane: (state: MatchState, lane: Lane) => boolean;
	/** The lane of the minute's gank; `"draw"` lets the gank draw it, as before E1. */
	readonly gank: (state: MatchState) => Lane | "draw" | null;
	readonly grub: (state: MatchState) => boolean;
	readonly soloKill: number;
	/**
	 * First minute a lane duel can end in a kill: before it, the level-1 kills
	 * are the invades' (plan 45, E5, user 13-12).
	 */
	readonly laneKillsFrom: number;
	readonly grubSplit: number;
	/** Whether a won lane takes plates of the loser's outer tower. */
	readonly plates: boolean;
	/** Whether the game has hunts from 14:00 (plan 45, E2). */
	readonly hunts: boolean;
	/** Whether the game has sieges from 14:00 (plan 45, E3). */
	readonly sieges: boolean;
	/** Whether the game has dives, and kills under a tower (plan 45, E4). */
	readonly dives: boolean;
	/** Share, per 10,000, of the hunts won by a laner that dives take (E4). */
	readonly diveHunts: number;
	/** Whether the game has invades before 14:00 (plan 45, E5). */
	readonly invades: boolean;
	/** Whether a kill in a lane before 14:00 can bring a roam (plan 45, E6). */
	readonly roams: boolean;
	/** Whether a gank kill brings the pros' moment around it (#1535). */
	readonly gankTrades: boolean;
}

const TODAY_LANES = new Set([3, 6, 9, 12]);
const TODAY_GANKS = new Set([4, 6, 8, 10, 12, 14]);

/** The fixed calendar before E1: what V3 compares against. */
export const TODAY: Calendar = {
	lane: (state) => TODAY_LANES.has(state.minute),
	gank: (state) => (TODAY_GANKS.has(state.minute) ? "draw" : null),
	grub: () => true,
	soloKill: SOLO_KILL.today,
	laneKillsFrom: 1,
	grubSplit: GRUB_SPLIT.today,
	plates: false,
	hunts: false,
	sieges: false,
	dives: false,
	diveHunts: 0,
	invades: false,
	roams: false,
	gankTrades: false,
};

/** The calendar of E1. */
export const VARIABLE: Calendar = {
	lane: (state, lane) => {
		const from = spanOf(state.minute);
		return from !== undefined && laneMinute(state, lane, from) === state.minute;
	},
	gank: gankLane,
	grub: grubContested,
	soloKill: SOLO_KILL.variable,
	laneKillsFrom: 3,
	grubSplit: GRUB_SPLIT.variable,
	plates: true,
	hunts: true,
	sieges: true,
	dives: true,
	diveHunts: DIVE_HUNTS,
	invades: true,
	roams: true,
	gankTrades: true,
};
