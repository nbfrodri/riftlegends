import type { MatchContent, Side } from "@rift-legends/contracts";
import { max } from "../../math";
import { CONTEST_IDS } from "../../rng/scopes";
import type { Rng } from "../../rng/streams";
import type { ConversionWindow } from "../conversion-window";
import { rebuiltNexusTower } from "../map-state";
import { gameSecond } from "../player-state";
import {
	inhibitorDown,
	LANES,
	type Lane,
	type MatchState,
	other,
} from "../state";
import {
	effectiveHealth,
	nexusTowerSeconds,
	siegeSeconds,
	structureSeconds,
} from "../turrets";
import { type ContestEvent, paid, roll } from "./contest";
import { edge, outcome } from "./edge";
import { type Objective, objectiveUp } from "./objectives";
import { type Reach, windowReach } from "./reach";
import { type Loss, structureEvent, type Target, target } from "./structures";

type Conversion = MatchContent["rules"]["conversion"];

/** The contest id of the conversion: its stream is `(…, minute, 46, second)`. */
export const CONVERSION_ID = CONTEST_IDS.conversion;

/** The objectives a winner goes for, best first. */
const OBJECTIVES: readonly Objective[] = ["baron", "elder", "dragon", "herald"];

/** How far each structure is along the way to the nexus. */
const progress = (next: Target) =>
	next.kind === "nexus"
		? 6
		: next.kind === "inhibitor"
			? 4
			: next.tier === 4
				? 5
				: next.tier;

/** The structure of `loser` that is furthest along, by lane order on a tie. */
function structure(loser: Loss, at: number, how: Reach) {
	let best: { lane: Lane; next: Target } | null = null;
	for (const lane of LANES) {
		const next = target(loser, lane, at, how);
		if (next && (!best || progress(next) > progress(best.next))) {
			best = { lane, next };
		}
	}
	return best;
}

type Goal =
	| { kind: "objective"; objective: Objective }
	| { kind: "structure"; lane: Lane; next: Target };

/**
 * What the winner goes for at second `at` of the game: the nexus, then a
 * baron or elder, then the rest.
 */
function goal(
	state: MatchState,
	side: Side,
	how: Reach,
	at: number,
): Goal | null {
	const found = structure(state[other(side)], at, how);
	if (found?.next.kind === "nexus") return { kind: "structure", ...found };
	const objective = OBJECTIVES.find((kind) => objectiveUp(state, kind, at));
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
	return structureCost(cost, taken.next, loser, at);
}

/**
 * Seconds the siege of `next` takes at second `at` of the game. The towers of
 * the lanes and the inhibitor go faster with the minute (E2); the nexus
 * towers and the nexus do not: in pro games the last inhibitor to the nexus
 * takes about 25 s at any game length (N1, plan 39, #1192).
 */
export function structureCost(
	cost: Conversion["cost"],
	next: Target,
	loser: Pick<Loss, "nexusTowers">,
	at: number,
) {
	if (next.kind === "nexus") return cost.nexus;
	if (next.kind === "inhibitor") return structureSeconds(cost.inhibitor, at);
	if (next.tier < 4) {
		return siegeSeconds(cost.tower, effectiveHealth(next.tier, at), at);
	}
	const rebuilt = rebuiltNexusTower(loser.nexusTowers, at);
	return nexusTowerSeconds(cost.nexusTower, effectiveHealth(4, at, rebuilt));
}

/**
 * One attempt of a window at its second (plan 08, #530): the winner decides
 * whether to go at all on the first one, then takes the next thing the state
 * offers if it wins the contest with the players that are up. What the
 * attempt costs in seconds is when the next one starts, and it never starts
 * before an event of the minute that is already told (`earliest`); the window ends when
 * the rival is level, the winner fails or nothing is left to take.
 */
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
	// With an inhibitor down the winner always goes on: the base is open (#1133).
	const opened = inhibitorDown(state[other(side)], now);
	if (
		!open.started &&
		!opened &&
		!roll(rng, rules.commit[open.lead - 1] ?? 0)
	) {
		return { events: [], window: null };
	}
	const aim = goal(
		state,
		side,
		windowReach(state, side, now, open.started),
		now,
	);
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
		{},
		undefined,
		now,
	);
	if ((roll(rng, result.blue) ? "blue" : "red") !== side) {
		return { events: [], window: null };
	}
	const base = {
		side,
		second: now - start,
		kills: [],
		...outcome(result, side),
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
					gold: paid(side, economy[aim.objective]),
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
			event.kind === "nexus" || next >= open.until
				? null
				: { ...open, at: next, started: true },
	};
}
