import type { MatchContent, Side } from "@rift-legends/contracts";
import { max } from "../../math";
import { CONTEST_IDS } from "../../rng/scopes";
import type { Rng } from "../../rng/streams";
import { withMarks } from "../attribution/champion-weights";
import { type ConversionWindow, leadAt } from "../conversion-window";
import { fellStructure, nexusTowersAt, rebuiltNexusTower } from "../map-state";
import { objectiveGold } from "../objective-gold";
import { gameSecond } from "../player-state";
import {
	inhibitorDown,
	LANES,
	type Lane,
	type MatchState,
	other,
} from "../state";
import { effectiveHealth, siegeSeconds, structureSeconds } from "../turrets";
import { aimsBaron, aimsElder } from "./baron-choice";
import { type ContestEvent, roll } from "./contest";
import { edge, outcome } from "./edge";
import { stepThrough } from "./nexus-siege";
import { type Objective, objectiveUp } from "./objectives";
import { pitCauses } from "./pit-side";
import { hasNumbers, NEXUS_LINE, type Reach, reach, siegeMarks } from "./reach";
import { type Loss, structureEvent, type Target, target } from "./structures";

type Conversion = MatchContent["rules"]["conversion"];

/** The contest id of the conversion: its stream is `(…, minute, 46, second)`. */
export const CONVERSION_ID = CONTEST_IDS.conversion;

/** The objectives a winner goes for, best first. */
const OBJECTIVES: readonly Objective[] = ["baron", "elder", "dragon", "herald"];

/** How far along an outer tower is: the first of its lane. */
const OUTER = 1;
/** How far along the nexus towers are: the base is open past them. */
const NEXUS_TOWER = 5;

/** How far each structure is along the way to the nexus. */
const progress = (next: Target) =>
	next.kind === "nexus"
		? 6
		: next.kind === "inhibitor"
			? 4
			: next.tier === 4
				? NEXUS_TOWER
				: next.tier;

/**
 * The structure of `loser` the winner goes for: the one furthest along, by
 * lane order on a tie, but a standing outer tower before any other lane
 * tower or inhibitor. After a won fight with an outer tower up, 92 % of the
 * towers the pros take first are outer ones (#1848); the nexus towers and
 * the nexus still come first.
 */
function structure(loser: Loss, at: number, how: Reach) {
	let best: { lane: Lane; next: Target } | null = null;
	let outer: { lane: Lane; next: Target } | null = null;
	for (const lane of LANES) {
		const next = target(loser, lane, at, how);
		if (!next) continue;
		if (!outer && progress(next) === OUTER) outer = { lane, next };
		if (!best || progress(next) > progress(best.next)) best = { lane, next };
	}
	return outer && best && progress(best.next) < NEXUS_TOWER ? outer : best;
}

type Goal =
	| { kind: "objective"; objective: Objective }
	| { kind: "structure"; lane: Lane; next: Target };

/**
 * The way of `side` to the nexus through `lane` from second `at`: its first
 * structure and the second it ends, or none if `side` cannot take it all or
 * is still at it at `until`. Each step is the one the attempt at its second
 * would find (`target`) and costs what it would (`costOf`), with the ones
 * before it down. The reach is that of second `at`: a defender who comes back
 * on the way is not foreseen, and the attempt after that finds its own (#1869).
 */
function wayToNexus(
	state: MatchState,
	side: Side,
	lane: Lane,
	how: Reach,
	at: number,
	until: number,
): { first: Goal; end: number } | null {
	const { rules } = state.context;
	let loser: Loss = state[other(side)];
	let first: Goal | null = null;
	let second = at;
	while (second < until) {
		const next = target(loser, lane, second, how);
		if (!next) return null;
		const step: Goal = { kind: "structure", lane, next };
		first ??= step;
		const end = second + costOf(rules.conversion.cost, step, loser, second);
		if (next.kind === "nexus") return { first, end };
		loser = fellStructure(loser, next, lane, second, rules);
		second = end;
	}
	return null;
}

/**
 * The first structure on the quickest way to the nexus, if `side` can take
 * it all before second `until`, when the rival is level again (#1848). From
 * 25:00 the pros end the game within 60 s of 57 % of the fights that kill
 * four or more with a lane open, and of 92 % with a base turret down.
 */
function finish(
	state: MatchState,
	side: Side,
	how: Reach,
	at: number,
	until: number,
): Goal | null {
	let quickest = until;
	let first: Goal | null = null;
	for (const lane of LANES) {
		const way = wayToNexus(state, side, lane, how, at, quickest);
		if (!way || way.end >= quickest) continue;
		quickest = way.end;
		first = way.first;
	}
	return first;
}

/**
 * What the winner goes for at second `at` of the game: the end, if it has
 * the time for it before `until` (`finish`), the nexus and its
 * towers, then a baron or an elder, as often as the pros do (#1254, #1951),
 * then the rest. The draw that leaves the baron stands with nothing else to take:
 * the pros take nothing after 30 % of the fights won by two with the first one
 * up, and going for it then left 45.8 % of the games with two barons or more
 * against their 36.1 %. With the base open the pros end it: they take 0.10
 * barons a game with it open, and the sim took 0.26 going for the baron first
 * (#1474).
 */
function goal(
	state: MatchState,
	side: Side,
	how: Reach,
	at: number,
	until: number,
): Goal | null {
	const end = finish(state, side, how, at, until);
	if (end) return end;
	const found = structure(state[other(side)], at, how);
	if (found && progress(found.next) >= NEXUS_TOWER)
		return { kind: "structure", ...found };
	const players = { blue: state.blue.players, red: state.red.players };
	const aims = (kind: Objective) => {
		if (kind === "elder") return aimsElder(state, side, at);
		if (kind !== "baron") return true;
		return aimsBaron(state, side, leadAt(players, side, at), at);
	};
	const objective = OBJECTIVES.find(
		(kind) => objectiveUp(state, kind, at) && aims(kind),
	);
	if (objective) return { kind: "objective", objective };
	return found ? { kind: "structure", ...found } : null;
}

/**
 * Seconds the siege of `taken` takes at second `at` (E2): a tower by its
 * effective health, a rebuilt nexus tower with the share of it it is back
 * with (#904); an inhibitor and the nexus by their base seconds, all of them
 * faster as the game goes. An objective costs what the rules say.
 */
function costOf(
	cost: Conversion["cost"],
	taken: Goal,
	loser: Loss,
	at: number,
) {
	if (taken.kind === "objective") return cost[taken.objective];
	const { next } = taken;
	if (next.kind !== "tower") return structureSeconds(cost[next.kind], at);
	const rebuilt =
		next.tier === 4 && rebuiltNexusTower(nexusTowersAt(loser, at), at);
	return siegeSeconds(cost.tower, effectiveHealth(next.tier, at, rebuilt), at);
}

/**
 * The reach of a window of `side` at second `now`: its own, but it goes for
 * the nexus only if the rival is still nearly beaten when it would fall
 * (#1951).
 */
function windowReach(state: MatchState, side: Side, now: number): Reach {
	const how = reach(state, side, now);
	const closing = how.closing && hasNumbers(state, side, now + NEXUS_LINE);
	return { ...how, closing };
}

/**
 * One attempt of a window at its second (plan 08, #530): the winner decides
 * whether to go at all on the first one, then takes the next thing the state
 * offers if it wins the contest with the players that are up. What the
 * attempt costs in seconds is when the next one starts, and it never starts
 * before an event of the minute that is already told (`earliest`); the window ends when
 * the rival is level, the winner fails, takes a baron (#1951) or has nothing
 * left to take.
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
export function stepWindow(
	state: MatchState,
	rng: Rng,
	/** Second of the minute before which an attempt cannot start: the facts already told. */
	earliest = 0,
): { events: ContestEvent[]; window: ConversionWindow | null } {
	const open = state.window;
	const rules = state.context.rules.conversion;
	if (!open) return { events: [], window: null };
	const start = gameSecond(state.minute, 0);
	const now = max(open.at, start + earliest);
	if (state.winner !== null || now >= open.until) {
		return { events: [], window: null };
	}
	if (now >= start + 60) return { events: [], window: open };
	const side = open.side;
	if (open.through) return stepThrough(state, open, now);
	// With an inhibitor down the winner always goes on: the base is open (#1133).
	const opened = inhibitorDown(state[other(side)], now);
	if (
		!open.started &&
		!opened &&
		!roll(rng, rules.commit[open.lead - 1] ?? 0)
	) {
		return { events: [], window: null };
	}
	const aim = goal(state, side, windowReach(state, side, now), now, open.until);
	if (!aim) return { events: [], window: null };
	// A siege that does not end before the rival is level again is not started:
	// the defenders are back and stop it. It draws nothing.
	const takes = costOf(rules.cost, aim, state[other(side)], now);
	if (aim.kind === "structure" && now + takes >= open.until) {
		return { events: [], window: null };
	}
	// One draw is kept apart: the contest below starts at the next one.
	rng.next();
	const result = edge(
		state,
		aim.kind === "objective" ? "objective" : "siege",
		// The pit counts as in its own contest (#363, #912).
		aim.kind === "objective" ? pitCauses(state, aim.objective) : {},
		undefined,
		now,
	);
	if ((roll(rng, result.blue) ? "blue" : "red") !== side) {
		return { events: [], window: null };
	}
	const marks =
		aim.kind === "structure" ? siegeMarks(state, side, aim.next, now) : [];
	const base = {
		side,
		second: now - start,
		kills: [],
		...withMarks(outcome(result, side), marks),
	};
	const { economy } = state.context.rules;
	const event: ContestEvent =
		aim.kind === "objective"
			? {
					...base,
					kind: aim.objective,
					zone:
						aim.objective === "dragon" || aim.objective === "elder"
							? "dragon-pit"
							: "baron-pit",
					...objectiveGold(
						state,
						aim.objective,
						{ blue: 0, red: 0, [side]: 1 },
						now,
					),
				}
			: structureEvent(
					aim.next,
					aim.lane,
					side,
					state[other(side)],
					state.minute,
					economy,
					base,
				).event;
	const next = now + takes;
	return {
		events: [event],
		window:
			// After a baron the team goes back to its base (#1951).
			event.kind === "nexus" || event.kind === "baron" || next >= open.until
				? null
				: { ...open, at: next, started: true },
	};
}
