import type { MatchEvent, Side } from "@rift-legends/contracts";
import { max } from "../math";
import { markAces } from "./aces";
import { afterFarm, killGold } from "./bounty";
import { AMBIENT_GOLD } from "./dead-passive";
import { stampDrake } from "./drakes";
import { markConversion } from "./early-fade";
import { recordPlays } from "./events";
import { earnFarm } from "./experience";
import { recordMultikills } from "./multikills";
import { withFirstTower } from "./objective-gold";
import { gameSecond, killSecond, timeDeaths } from "./player-state";
import { applyEvents, earnPassive, type MatchState, other } from "./state";

// What the events of a minute do to the state, apart from the contests that
// decide them: the same events can be told again without drawing anything.

/** A minute as it was played. */
export interface PlayedMinute {
	/** The state it leaves and its events, in time order. */
	readonly state: MatchState;
	readonly events: MatchEvent[];
	/** What each of its steps resolved, in the order they were told. */
	readonly steps: readonly (readonly MatchEvent[])[];
	/** The second the nexus fell; 60 otherwise. */
	readonly end: number;
}

const withPassive = (state: MatchState, minute: number) => ({
	blue: earnPassive(state, "blue", minute),
	red: earnPassive(state, "red", minute),
});

/** The state the next minute of `state` starts from, with its passive income. */
export function openMinute(state: MatchState): MatchState {
	const minute = state.minute + 1;
	const income = withPassive(state, minute);
	const { slots } = state.context;
	const farm = [...slots].map(([player, { side, index }]) => {
		const earned =
			(income[side].paid[index] ?? 0) - (state[side].paid[index] ?? 0);
		return [player, max(0, earned - AMBIENT_GOLD)] as const;
	});
	const discounts = afterFarm(state.plays.discounts, farm);
	return { ...state, minute, ...income, plays: { ...state.plays, discounts } };
}

/** Tells what one step of the minute resolved: its marks and what it leaves. */
export function tell(
	state: MatchState,
	resolved: readonly MatchEvent[],
): Pick<PlayedMinute, "state" | "events"> {
	const timed = withFirstTower(state, resolved).map((event) =>
		stampDrake(state, timeDeaths(state, event)),
	);
	const { plays, events } = recordPlays(state, timed.map(recordMultikills));
	return { state: applyEvents({ ...state, plays }, events), events };
}

/** Minutes between two marks of the gold in the pros' timelines. */
const GOLD_MARK = 5;

/**
 * What is known only as the minute that began in `before` ends, at second
 * `end`, with `told` as its events left it.
 */
export function closeMinute(
	before: MatchState,
	told: MatchState,
	events: readonly MatchEvent[],
	end: number,
): Pick<PlayedMinute, "state" | "events"> {
	// Each player farms his experience for the seconds he was up in it (#338).
	const xp = earnFarm(before, told, events, told.minute, end);
	let current: MatchState = {
		...told,
		blue: { ...told.blue, xp: xp.blue },
		red: { ...told.red, xp: xp.red },
	};
	// A nexus at second 0 ends the game as the minute begins: nobody earned
	// that minute's passive income, as the players' stats count it.
	if (end === 0) current = unearned(current, before);
	// What the minute earned is now the players' to spend on items.
	current = {
		...current,
		blue: { ...current.blue, banked: current.blue.paid },
		red: { ...current.red, banked: current.red.paid },
	};
	if (current.minute % GOLD_MARK === 0) {
		const goldMark = { blue: current.blue.paid, red: current.red.paid };
		current = { ...current, goldMark };
	}
	// Stable: events of the same second keep the order they resolved in.
	const ordered = [...events].sort((a, b) => a.second - b.second);
	return { state: markConversion(current), events: markAces(before, ordered) };
}

/** `current` without the passive income each side earned from `before`. */
function unearned(current: MatchState, before: MatchState): MatchState {
	const earned = withPassive(before, current.minute);
	const side = (which: Side) => {
		const now = current[which];
		const was = before[which];
		const won = earned[which];
		return {
			...now,
			gold: now.gold - (won.gold - was.gold),
			paid: now.paid.map(
				(gold, i) => gold - ((won.paid[i] ?? 0) - (was.paid[i] ?? 0)),
			),
		};
	};
	return { ...current, blue: side("blue"), red: side("red") };
}

/** Whether `event` has a kill after second `end` of the game. */
const isLate = (event: MatchEvent, end: number) =>
	event.kills.some((kill) => killSecond(event, kill) > end);

/**
 * The marks of `event` that the `kills` it keeps still explain: a
 * chase that kept one kill did not go on, and a melee support who did not fall
 * explains no death.
 */
function marksUntil(
	{ context }: MatchState,
	event: MatchEvent,
	kills: MatchEvent["kills"],
) {
	const support = context[other(event.side)].players.support;
	const fell = (all: MatchEvent["kills"]) =>
		all.some(({ victim }) => victim === support);
	return event.causes.filter(
		({ key }) =>
			!(key === "chaseAgain" && kills.length < 2) &&
			!(key === "melee" && fell(event.kills) && !fell(kills)),
	);
}

/** `event`, not told yet, with only its kills up to second `end` of the game and their gold. */
function until(state: MatchState, event: MatchEvent, end: number): MatchEvent {
	if (!isLate(event, end)) return event;
	const { slots, rules } = state.context;
	const gold = { ...event.gold };
	const kills = event.kills.filter((kill) => {
		if (killSecond(event, kill) <= end) return true;
		const side = slots.get(kill.killer)?.side ?? event.side;
		gold[side] -= killGold([kill], rules.economy);
		return false;
	});
	return { ...event, kills, gold, causes: marksUntil(state, event, kills) };
}

/** `minute`, from the state `before` it, told again up to second `end` of the game. */
function retell(
	before: MatchState,
	minute: PlayedMinute,
	end: number,
): PlayedMinute {
	const steps = minute.steps.map((step) =>
		step.map((event) => until(before, event, end)),
	);
	let current = openMinute(before);
	const events: MatchEvent[] = [];
	for (const step of steps) {
		const told = tell(current, step);
		current = told.state;
		events.push(...told.events);
	}
	// The window is the loop's, not the events'.
	current = { ...current, window: minute.state.window };
	return {
		...closeMinute(before, current, events, minute.end),
		steps,
		end: minute.end,
	};
}

/**
 * The `minutes` of a whole game from `start` without the kills timed after its
 * nexus (#1991). A fight or a chase is told whole when it starts and nobody
 * knows then that the nexus falls between two of its kills. Once it is known,
 * the minutes from that fight on are told again without them: gold, streaks,
 * experience and stats never read them, and nothing is drawn, so what each
 * contest decided and who wins stay.
 */
export function withoutLateKills(
	start: MatchState,
	minutes: readonly PlayedMinute[],
): readonly PlayedMinute[] {
	const last = minutes.at(-1);
	if (!last) return minutes;
	const end = gameSecond(last.state.minute, last.end);
	const first = minutes.findIndex(({ events }) =>
		events.some((event) => isLate(event, end)),
	);
	if (first < 0) return minutes;
	const told = minutes.slice(0, first);
	for (const minute of minutes.slice(first))
		told.push(retell(told.at(-1)?.state ?? start, minute, end));
	return told;
}
