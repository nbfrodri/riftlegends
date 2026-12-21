import type { Side } from "@rift-legends/contracts";
import { idiv } from "../../math/int";
import { CONTEST_IDS } from "../../rng/scopes";
import type { MatchCause } from "../cause-keys";
import { planCause } from "../initiative";
import { gameSecond } from "../player-state";
import { type Calendar, VARIABLE } from "../schedule";
import { pitPriority } from "../siege-priority";
import { GRUBS, type MatchState, SOUL } from "../state";
import { windowBoost } from "../ultimates";
import { type Contest, paid, roll, type Window } from "./contest";
import { edge, outcome } from "./edge";
import { pitSide } from "./pit-side";
import { used } from "./resources";
import { trySteal } from "./steal";

export type Objective = "dragon" | "herald" | "baron" | "elder";

/** Chance, per 10,000 and minute, that a spawned baron or elder is contested without a fight. */
const UNFORCED_PIT = 2500;

/**
 * Chance, per 10,000 and whole minute, that a spawned dragon is contested:
 * the first one and the rest, from how long the 2026 pros leave each dragon
 * up (`timelines.json`, K35 `dragonWait`; #1197). It is the pros' rate of
 * every take, those after a won fight included, so the takes in the window
 * after a won fight count on top of it. A minute the dragon is only partly
 * up gets a linear share of it (`dragonChance`). Both are open in #1347.
 */
export const UNFORCED_DRAGON = { first: 2901, later: 7133 } as const;

/** Edge of a team whose strategy puts this objective first. A balance constant. */
const PRIORITY_POINTS = 30_000;
/**
 * Edge of a team that sieged a lane next to the pit in this minute or the
 * last (plan 45, E3). A balance constant: the sieging team takes the pit's
 * next objective about as often as the pros' pokes do (61 %).
 */
const SIEGE_PRIORITY_POINTS = 1_500_000;

const soul = (state: MatchState) =>
	state.blue.dragons >= SOUL || state.red.dragons >= SOUL;

type Pit = Objective | "grub";

const AVAILABLE: Record<Pit, (state: MatchState) => boolean> = {
	grub: (state) => state.blue.grubs + state.red.grubs === 0,
	dragon: (state) => !soul(state),
	// One herald a game: taken, it is gone (#904).
	herald: (state) => state.blue.heralds + state.red.heralds === 0,
	baron: () => true,
	elder: soul,
};

/** Second of the game a pit's objective leaves, if it does (#904). */
export function despawnOf(state: MatchState, kind: Pit) {
	const { objectives } = state.context.rules;
	return kind === "grub" || kind === "herald"
		? objectives[kind].despawn
		: undefined;
}

/** Whether the objective has spawned, has not left and can be taken at `at`. */
export function objectiveUp(state: MatchState, kind: Pit, at: number) {
	const despawn = despawnOf(state, kind);
	return (
		state.objectives[kind] <= at &&
		(despawn === undefined || at < despawn) &&
		AVAILABLE[kind](state)
	);
}

/**
 * The seconds of the current minute the objective is up in (#904), or null:
 * from its spawn or respawn until it leaves, each at its exact second.
 */
function pitWindow(state: MatchState, kind: Pit): Window | null {
	if (!AVAILABLE[kind](state)) return null;
	const start = gameSecond(state.minute, 0);
	const ready = state.objectives[kind] - start;
	const despawn = despawnOf(state, kind);
	const left = despawn === undefined ? 60 : despawn - start;
	const from = ready > 0 ? ready : 0;
	const to = left < 60 ? left : 60;
	return from < to ? [from, to] : null;
}

/** A pit's contest is due in the minutes its objective is up in, inside them. */
const inPit = (kind: Pit) => ({
	due: (state: MatchState) => pitWindow(state, kind) !== null,
	window: (state: MatchState): Window => pitWindow(state, kind) ?? [0, 60],
});

const FAVOURED_BY: Record<Objective, "dragon" | "baron"> = {
	dragon: "dragon",
	elder: "dragon",
	herald: "baron",
	baron: "baron",
};

/** The objective priority of a strategy that puts the pit of `kind` first. */
export const priorityOf = (kind: Pit) =>
	FAVOURED_BY[kind === "grub" ? "herald" : kind];

/**
 * Chance, per 10,000, that a spawned baron or elder (or a dragon, with its
 * own `base`) is contested at `at` without a fight: more often for the side
 * with more ultimates ready (#339).
 */
export function pitChance(state: MatchState, at: number, base = UNFORCED_PIT) {
	const boost = windowBoost(state, at);
	return idiv(base * (100 + boost.blue + boost.red), 100);
}

/**
 * Chance, per 10,000, that a spawned dragon is contested at `at` (#1197): the
 * pro chance of its whole minute, in proportion to the seconds of the minute
 * it is up, and more often with ultimates ready, as the baron and the elder.
 */
function dragonChance(state: MatchState, at: number) {
	const [from, to] = pitWindow(state, "dragon") ?? [0, 60];
	const first = state.blue.dragons + state.red.dragons === 0;
	const perMinute = first ? UNFORCED_DRAGON.first : UNFORCED_DRAGON.later;
	return pitChance(state, at, idiv(perMinute * (to - from), 60));
}

/**
 * What a pit's contest at second `at` adds on top, by side: the priority of a
 * strategy that puts it first, the side of the map the pit is on (#363), a
 * siege of a lane next to it (plan 45, E3) and the team's game plan (#355).
 */
export function objectiveBonuses(state: MatchState, kind: Pit, at: number) {
	const favoured = priorityOf(kind);
	const side = pitSide(kind);
	const of = (team: Side): MatchCause[] => [
		...(state.context[team].strategy.objectives === favoured
			? [{ key: "strategy", points: PRIORITY_POINTS } as const]
			: []),
		...(side[team] ? [side[team]] : []),
		...(pitPriority(state.sieges, favoured, team, at)
			? [{ key: "lanePressure", points: SIEGE_PRIORITY_POINTS } as const]
			: []),
		...planCause(state, team, "pit"),
	];
	return { blue: of("blue"), red: of("red") };
}

/** The opening contest decides who controls the pit and starts the objective. */
const objective = (kind: Objective, id: number): Contest => ({
	id,
	...inPit(kind),
	// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
	resolve(state, rng, second) {
		const at = gameSecond(state.minute, second);
		// Nobody walks into the pit on its own: the big objectives are mostly
		// taken in the window after a won fight (plan 08, #530), and a dragon
		// is not always contested as it spawns (#1197).
		if (
			(kind === "baron" || kind === "elder") &&
			!roll(rng, pitChance(state, at))
		)
			return [];
		if (kind === "dragon" && !roll(rng, dragonChance(state, at))) return [];
		const result = edge(
			state,
			"objective",
			objectiveBonuses(state, kind, at),
			undefined,
			at,
		);
		const controlling: Side = roll(rng, result.blue) ? "blue" : "red";
		const stolen =
			kind === "elder" ? undefined : trySteal(state, controlling, id, at);
		const award = stolen
			? {
					...stolen,
					...(result.down ? { down: result.down } : {}),
					...used(result),
				}
			: {
					side: controlling,
					...outcome(result, controlling),
				};
		return [
			{
				kind,
				zone:
					kind === "dragon" || kind === "elder" ? "dragon-pit" : "baron-pit",
				second,
				kills: [],
				gold: paid(award.side, state.context.rules.economy[kind]),
				...award,
			},
		];
	},
});

/**
 * The one group of void grubs, a single contest while they are up: the winner
 * usually takes all three, sometimes two and the other side one (the
 * calendar's split). The calendar says in which minutes they are contested,
 * so they can leave untaken (plan 45, E1). It draws from its own stream
 * (`CONTEST_IDS.grub`).
 */
const grub = (calendar: Calendar): Contest => ({
	id: CONTEST_IDS.grub,
	due: (state) => inPit("grub").due(state) && calendar.grub(state),
	window: inPit("grub").window,
	resolve(state, rng, second) {
		const at = gameSecond(state.minute, second);
		const result = edge(
			state,
			"objective",
			objectiveBonuses(state, "grub", at),
			undefined,
			at,
		);
		const winner: Side = roll(rng, result.blue) ? "blue" : "red";
		const split = roll(rng, calendar.grubSplit);
		const grubs = { blue: 0, red: 0, [winner]: split ? GRUBS - 1 : GRUBS };
		if (split) grubs[winner === "blue" ? "red" : "blue"] = 1;
		const { grub: pay } = state.context.rules.economy;
		return [
			{
				kind: "grub",
				side: winner,
				zone: "baron-pit",
				second,
				kills: [],
				grubs,
				gold: { blue: pay * grubs.blue, red: pay * grubs.red },
				...outcome(result, winner),
			},
		];
	},
});

/** The contests of the pits, with the grubs on `calendar`. */
export const objectiveContests = (calendar: Calendar): readonly Contest[] => [
	grub(calendar),
	objective("dragon", CONTEST_IDS.dragon),
	objective("herald", CONTEST_IDS.herald),
	objective("baron", CONTEST_IDS.baron),
	objective("elder", CONTEST_IDS.elder),
];

export const OBJECTIVE_CONTESTS: readonly Contest[] =
	objectiveContests(VARIABLE);
