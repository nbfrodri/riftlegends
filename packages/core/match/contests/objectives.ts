import type { Side } from "@rift-legends/contracts";
import { CONTEST_IDS } from "../../rng/scopes";
import type { MatchCause } from "../cause-keys";
import { gameSecond } from "../player-state";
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

/** Edge of a team whose strategy puts this objective first. A balance constant. */
const PRIORITY_POINTS = 30_000;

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
 * Chance, per 10,000, that a spawned baron or elder is contested at `at`
 * without a fight: more often for the side with more ultimates ready (#339).
 */
export function pitChance(state: MatchState, at: number) {
	const boost = windowBoost(state, at);
	return (UNFORCED_PIT * (100 + boost.blue + boost.red)) / 100;
}

/**
 * What a pit's contest adds on top, by side: the priority of a strategy that
 * puts it first and the side of the map the pit is on (#363).
 */
function bonuses(state: MatchState, kind: Pit) {
	const favoured = priorityOf(kind);
	const side = pitSide(kind);
	const of = (team: Side): MatchCause[] => [
		...(state.context[team].strategy.objectives === favoured
			? [{ key: "strategy", points: PRIORITY_POINTS } as const]
			: []),
		...(side[team] ? [side[team]] : []),
	];
	return { blue: of("blue"), red: of("red") };
}

/** The opening contest decides who controls the pit and starts the objective. */
const objective = (kind: Objective, id: number): Contest => ({
	id,
	...inPit(kind),
	resolve(state, rng, second) {
		const at = gameSecond(state.minute, second);
		// Nobody walks into the pit on its own: the big objectives are mostly
		// taken in the window after a won fight (plan 08, #530).
		if (
			(kind === "baron" || kind === "elder") &&
			!roll(rng, pitChance(state, at))
		)
			return [];
		const result = edge(
			state,
			"objective",
			bonuses(state, kind),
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

/** Chance, per 10,000, that the loser of the group still takes one grub (2-1). */
const GRUB_SPLIT = 1500;

/**
 * The one group of void grubs, a single contest from their spawn until they
 * leave: the winner usually takes all three, sometimes two and the
 * other side one. It draws from its own stream (`CONTEST_IDS.grub`).
 */
const grub: Contest = {
	id: CONTEST_IDS.grub,
	...inPit("grub"),
	resolve(state, rng, second) {
		const result = edge(
			state,
			"objective",
			bonuses(state, "grub"),
			undefined,
			gameSecond(state.minute, second),
		);
		const winner: Side = roll(rng, result.blue) ? "blue" : "red";
		const split = roll(rng, GRUB_SPLIT);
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
};

export const OBJECTIVE_CONTESTS: readonly Contest[] = [
	grub,
	objective("dragon", CONTEST_IDS.dragon),
	objective("herald", CONTEST_IDS.herald),
	objective("baron", CONTEST_IDS.baron),
	objective("elder", CONTEST_IDS.elder),
];
