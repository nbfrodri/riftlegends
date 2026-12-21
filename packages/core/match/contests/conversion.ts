import type { MatchContent, Side } from "@rift-legends/contracts";
import towers from "../../content/real/pro-towers.json";
import { max } from "../../math";
import { idiv } from "../../math/int";
import { CONTEST_IDS, SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng, type Rng } from "../../rng/streams";
import type { ConversionWindow } from "../conversion-window";
import { nexusTowersAt, rebuiltNexusTower } from "../map-state";
import { gameSecond } from "../player-state";
import {
	inhibitorDown,
	LANES,
	type Lane,
	type MatchState,
	other,
} from "../state";
import { effectiveHealth, siegeSeconds, structureSeconds } from "../turrets";
import { type ContestEvent, paid, roll } from "./contest";
import { edge, outcome } from "./edge";
import { type Objective, objectiveUp } from "./objectives";
import { pitSide } from "./pit-side";
import { type Reach, reach } from "./reach";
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

/** The tier of the base turret, the last tower of a lane. */
const BASE_TIER = 3;
const SCALE = 10_000;
/**
 * Chance, per 10,000, that a window that can close first takes the base
 * turret of another lane whose inner tower is down: the pros took 42 % of
 * those standing a minute before the end of a game with the base open by
 * its end (`pro-towers.json`, `finalPush`, #1848).
 */
const FINAL_PUSH = idiv(
	towers.finalPush.fell * SCALE,
	towers.finalPush.standing,
);

/**
 * The base turret the final push of `side` takes on the way at second `at`,
 * if any, and only one whose siege ends before `until`: one draw per lane
 * and game on its own stream, as the pros' share is one per game.
 */
function onTheWay(
	state: MatchState,
	side: Side,
	how: Reach,
	at: number,
	until: number,
): Goal | null {
	const loser = state[other(side)];
	const { seed, game, rules } = state.context;
	for (const [index, lane] of LANES.entries()) {
		const next = target(loser, lane, at, how);
		if (next?.kind !== "tower" || next.tier !== BASE_TIER) continue;
		const rng = createRng(
			deriveSeed(
				seed,
				SCOPES.match,
				game,
				CONTEST_IDS.finalPush,
				side === "blue" ? 0 : 1,
				index,
			),
		);
		const aim: Goal = { kind: "structure", lane, next };
		if (
			roll(rng, FINAL_PUSH) &&
			at + costOf(rules.conversion.cost, aim, loser, at) < until
		)
			return aim;
	}
	return null;
}

/**
 * What the winner goes for at second `at` of the game: the nexus and its
 * towers, then a baron or elder, then the rest. With the base open the pros
 * end it: they take 0.10 barons a game with it open, and the sim took 0.26
 * going for the baron first (#1474). On the way to the nexus they take
 * base turrets of other lanes (`onTheWay`, #1848).
 */
function goal(
	state: MatchState,
	side: Side,
	how: Reach,
	at: number,
	until: number,
): Goal | null {
	const found = structure(state[other(side)], at, how);
	if (found && progress(found.next) >= NEXUS_TOWER)
		return (
			onTheWay(state, side, how, at, until) ?? { kind: "structure", ...found }
		);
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
	const { next } = taken;
	if (next.kind !== "tower") return structureSeconds(cost[next.kind], at);
	const rebuilt =
		next.tier === 4 && rebuiltNexusTower(nexusTowersAt(loser, at), at);
	return siegeSeconds(cost.tower, effectiveHealth(next.tier, at, rebuilt), at);
}

/**
 * One attempt of a window at its second (plan 08, #530): the winner decides
 * whether to go at all on the first one, then takes the next thing the state
 * offers if it wins the contest with the players that are up. What the
 * attempt costs in seconds is when the next one starts, and it never starts
 * before an event of the minute that is already told (`earliest`); the window ends when
 * the rival is level, the winner fails or nothing is left to take.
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
	// With an inhibitor down the winner always goes on: the base is open (#1133).
	const opened = inhibitorDown(state[other(side)], now);
	if (
		!open.started &&
		!opened &&
		!roll(rng, rules.commit[open.lead - 1] ?? 0)
	) {
		return { events: [], window: null };
	}
	const aim = goal(state, side, reach(state, side, now), now, open.until);
	if (!aim) return { events: [], window: null };
	// A siege that does not end before the rival is level again is not started:
	// the defenders are back and stop it. It draws nothing.
	const takes = costOf(rules.cost, aim, state[other(side)], now);
	if (aim.kind === "structure" && now + takes >= open.until) {
		return { events: [], window: null };
	}
	// One draw is kept apart: the contest below starts at the next one.
	rng.next();
	// The side of the map counts in the pit as in its own contest (#363).
	const pit = aim.kind === "objective" ? pitSide(aim.objective) : {};
	const result = edge(
		state,
		aim.kind === "objective" ? "objective" : "siege",
		{ blue: pit.blue ? [pit.blue] : [], red: pit.red ? [pit.red] : [] },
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
