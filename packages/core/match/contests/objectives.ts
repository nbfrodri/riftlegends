import type { Side } from "@rift-legends/contracts";
import { SCALE } from "../../math";
import { idiv } from "../../math/int";
import { CONTEST_IDS } from "../../rng/scopes";
import { withMarks } from "../attribution/champion-weights";
import type { MatchCause } from "../cause-keys";
import { planCause } from "../initiative";
import { chanceWithin } from "../minute-chance";
import { objectiveGold } from "../objective-gold";
import { gameSecond } from "../player-state";
import { type Calendar, VARIABLE } from "../schedule";
import { pitPriority } from "../siege-priority";
import { GRUBS, type MatchState, soulTaken } from "../state";
import { windowBoost } from "../ultimates";
import { baronAlone, fightPresses, pickedOff } from "./baron-choice";
import { baronOrder, goldInvites, LATER_GOLD } from "./baron-gold";
import { type Contest, roll, type Window } from "./contest";
import { edge, outcome } from "./edge";
import { pitCauses } from "./pit-side";
import { pitTake } from "./pit-take";
import { trySteal } from "./steal";

export type Objective = "dragon" | "herald" | "baron" | "elder";

/** Chance, per 10,000 and minute, that a spawned elder is contested without a fight. */
const UNFORCED_PIT = 2500;

/** Edge of a team whose strategy puts this objective first. A balance constant. */
const PRIORITY_POINTS = 30_000;

type Pit = Objective | "grub";

const AVAILABLE: Record<Pit, (state: MatchState) => boolean> = {
	grub: (state) => state.blue.grubs + state.red.grubs === 0,
	dragon: (state) => !soulTaken(state),
	// One herald a game: taken, it is gone (#904).
	herald: (state) => state.blue.heralds + state.red.heralds === 0,
	baron: () => true,
	elder: soulTaken,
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
 * Chance, per 10,000, that a spawned elder (or a dragon or a baron, with its
 * own `base`) is contested at `at` without a fight: more often for the side
 * with more ultimates ready (#339).
 */
export function pitChance(state: MatchState, at: number, base = UNFORCED_PIT) {
	const boost = windowBoost(state, at);
	return idiv(base * (100 + boost.blue + boost.red), 100);
}

/**
 * Chance, per 10,000, that a spawned dragon is contested at `at` (#1197): the
 * pro chance of the seconds of the minute it is up (#1347), and more often
 * with ultimates ready, as the baron and the elder. The pro minute after a won
 * fight is out of it, takes and seconds: that fight's window adds its own.
 */
export function dragonChance(state: MatchState, at: number) {
	const [from, to] = pitWindow(state, "dragon") ?? [0, 60];
	const first = state.blue.drakes.length + state.red.drakes.length === 0;
	const { dragon } = state.context.rules.plays;
	const perMinute = first ? dragon.first : dragon.later;
	return pitChance(state, at, chanceWithin(perMinute, to - from));
}

/** As `dragonChance`, that a spawned baron is contested at `at` (#1254, #1982). */
export function baronChance(state: MatchState, at: number) {
	const [from, to] = pitWindow(state, "baron") ?? [0, 60];
	return pitChance(state, at, chanceWithin(baronAlone(state, at), to - from));
}

/**
 * As `baronChance`, that an elder is contested at `at`: never while the winner
 * of a team fight has more players up, whose window takes it (#1951).
 */
export const elderChance = (state: MatchState, at: number) =>
	fightPresses(state, at) ? 0 : pitChance(state, at);

/** Chance that a pit up is contested at `at`; the herald always is. */
function contestChance(
	state: MatchState,
	kind: Exclude<Objective, "herald">,
	at: number,
) {
	if (kind === "dragon") return dragonChance(state, at);
	return kind === "baron" ? baronChance(state, at) : elderChance(state, at);
}

/**
 * What a pit's contest at second `at` adds on top, by side: the priority of a
 * strategy that puts it first, what the pit itself adds (`pitCauses`), a siege
 * of a lane next to it (plan 45, E3) and the team's game plan (#355). In a
 * later baron the gold weighs more too (#2069).
 */
export function objectiveBonuses(state: MatchState, kind: Pit, at: number) {
	const favoured = priorityOf(kind);
	const pit = pitCauses(state, kind);
	const siege = state.context.rules.plays.siege.pitPriority;
	const of = (team: Side): MatchCause[] => [
		...(state.context[team].strategy.objectives === favoured
			? [{ key: "strategy", points: PRIORITY_POINTS } as const]
			: []),
		...pit[team],
		...(pitPriority(state.sieges, favoured, team, at)
			? [{ key: "lanePressure", points: siege } as const]
			: []),
		...planCause(state, team, "pit"),
	];
	const later = kind === "baron" && baronOrder(state) === "later";
	return {
		blue: of("blue"),
		red: of("red"),
		goldWeight: later ? LATER_GOLD : SCALE,
	};
}

/** The mark of a baron taken after picking off a rival: it says why they went. */
const PICKED: MatchCause = { key: "afterPick", points: 0 };
/** As `PICKED`, that they were ahead in gold, which makes a side go more often (#2069). */
const INVITED: MatchCause = { key: "pickGold", points: 0 };

/** The marks, if the side that picked off a rival took the baron it went for. */
function pickMarks(
	state: MatchState,
	kind: Objective,
	{ side, steal }: { readonly side: Side; readonly steal?: unknown },
	at: number,
) {
	if (kind !== "baron" || steal || pickedOff(state, at) !== side) return [];
	return goldInvites(state, side) ? [PICKED, INVITED] : [PICKED];
}

/** The opening contest decides who controls the pit and starts the objective. */
const objective = (kind: Objective, id: number): Contest => ({
	id,
	...inPit(kind),
	resolve(state, rng, second) {
		const at = gameSecond(state.minute, second);
		// Nobody walks into the pit on its own: the big objectives are mostly
		// taken in the window after a won fight (plan 08, #530), and a dragon
		// is not always contested as it spawns (#1197).
		if (kind !== "herald" && !roll(rng, contestChance(state, kind, at)))
			return [];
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
		const taken = pitTake(state, kind, second, result, controlling, stolen);
		return [withMarks(taken, pickMarks(state, kind, taken, at))];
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
		const split = roll(rng, calendar.grubSplit(state));
		const grubs = { blue: 0, red: 0, [winner]: split ? GRUBS - 1 : GRUBS };
		if (split) grubs[winner === "blue" ? "red" : "blue"] = 1;
		return [
			{
				kind: "grub",
				side: winner,
				zone: "baron-pit",
				second,
				kills: [],
				grubs,
				...objectiveGold(state, "grub", grubs, at),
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
