import type { MatchEvent } from "@rift-legends/contracts";
import { max } from "../math";
import { int } from "../rng/helpers";
import { CONTEST_IDS, SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng, type Rng } from "../rng/streams";
import { markAces } from "./aces";
import {
	type Contest,
	type ContestEvent,
	windowSecond,
} from "./contests/contest";
import { CONVERSION_ID, stepWindow } from "./contests/conversion";
import { DIVE_CONTEST } from "./contests/dive";
import { FIGHT_CONTEST } from "./contests/fights";
import { withGankTrades } from "./contests/gank-trades";
import { huntContest } from "./contests/hunt";
import { INVADE_CONTEST } from "./contests/invade";
import { LANE_CONTESTS, laneContests } from "./contests/lane";
import { followSiege, withNexusSiege } from "./contests/nexus-siege";
import { objectiveContests } from "./contests/objectives";
import { withRoams } from "./contests/roam";
import { SIEGE_CONTESTS } from "./contests/siege";
import { STRUCTURE_CONTESTS } from "./contests/structures";
import { markUnderTower } from "./contests/under-tower";
import { stampDrake } from "./drakes";
import { markConversion } from "./early-fade";
import { recordPlays } from "./events";
import { earnFarm } from "./experience";
import { recordMultikills } from "./multikills";
import { withFirstTower } from "./objective-gold";
import { gameSecond, timeDeaths } from "./player-state";
import { type Calendar, VARIABLE } from "./schedule";
import { trackSnapshots } from "./snapshot";
import {
	applyEvents,
	createMatch,
	earnPassive,
	type MatchSetup,
	type MatchState,
} from "./state";

export type { Contest } from "./contests/contest";
export { LANE_CONTESTS };

/** Every contest of a game on `calendar`, in the order they resolve within a minute. */
export function matchContests(calendar: Calendar): readonly Contest[] {
	// With dives, the kills of the other plays can be under a tower (E4).
	const kills = (contest: Contest) =>
		calendar.dives ? markUnderTower(contest) : contest;
	// With roams, a kill in a lane before 14:00 can bring one (E6).
	const roams = (contest: Contest) =>
		calendar.roams ? withRoams(contest) : contest;
	// With trades, a gank kill brings the pros' moment around it (#1535).
	const trades = (contest: Contest) =>
		calendar.gankTrades && contest.id === CONTEST_IDS.gank
			? withGankTrades(contest)
			: contest;
	return [
		...laneContests(calendar).map((contest) => trades(roams(kills(contest)))),
		...objectiveContests(calendar),
		kills(FIGHT_CONTEST),
		...STRUCTURE_CONTESTS.map(withNexusSiege),
		...(calendar.hunts ? [kills(huntContest(calendar))] : []),
		...(calendar.sieges ? SIEGE_CONTESTS : []),
		...(calendar.dives ? [roams(DIVE_CONTEST)] : []),
		...(calendar.invades ? [INVADE_CONTEST] : []),
	];
}

/** Every contest of a game, on the calendar of plan 45 (#1395). */
export const MATCH_CONTESTS: readonly Contest[] = matchContests(VARIABLE);

/** Far past any real game: reaching it means no contest can end the game. */
const RUNAWAY = 120;

export const matchDuration = (last: MatchEvent | undefined): number =>
	last ? (last.minute - 1) * 60 + last.second : 0;

/** One thing to resolve in a minute: a due contest or an attempt of a window. */
type Step = {
	readonly second: number;
	readonly id: number;
	readonly contest?: Contest;
};

const byOrder = (a: Step, b: Step) => a.second - b.second || a.id - b.id;

/**
 * Plays one more minute. Each due contest draws from its own stream
 * `(seed, match, game, minute, contest)`, so adding one never moves the rest,
 * and its first draw is the second it happens at, taken into the contest's
 * window when it has one (#904). The contests then resolve
 * one by one in (second, id) order, each over the state the earlier ones
 * left: their deaths, objectives and gold (plan 08, #528). A fight won in
 * numbers opens a window whose attempts take their place in that order, one at
 * a time, and may go on into the next minute (#530).
 */
export function playMinute(
	state: MatchState,
	contests: readonly Contest[],
): { state: MatchState; events: MatchEvent[] } {
	const { seed, game } = state.context;
	const minute = state.minute + 1;
	const start = gameSecond(minute, 0);
	const earned = {
		blue: earnPassive(state, "blue", minute),
		red: earnPassive(state, "red", minute),
	};
	let current: MatchState = { ...state, minute, ...earned };
	const stream = (...ids: readonly number[]) =>
		createRng(deriveSeed(seed, SCOPES.match, game, minute, ...ids));
	const streams = new Map<Contest, Rng>();
	const queue: Step[] = contests
		.filter((contest) => contest.due(current))
		.map((contest) => {
			const rng = stream(contest.id);
			streams.set(contest, rng);
			const draw = int(rng, 0, 59);
			const window = contest.window?.(current);
			return {
				contest,
				id: contest.id,
				second: window ? windowSecond(draw, window) : draw,
			};
		});
	const events: MatchEvent[] = [];
	/**
	 * The next attempt of the window, if it falls in this minute: never before
	 * a fact already told, so its effects come after what happens until then.
	 */
	const schedule = () => {
		// One attempt waits at a time: a new window replaces the old one.
		const stale = queue.findIndex((step) => !step.contest);
		if (stale >= 0) queue.splice(stale, 1);
		const at = current.window ? current.window.at - start : 60;
		const told = events.reduce((latest, e) => max(latest, e.second), 0);
		if (at < 60) queue.push({ id: CONVERSION_ID, second: max(at, told) });
	};
	schedule();
	// Nothing happens from the second the nexus falls.
	let end = 60;
	while (queue.length > 0) {
		queue.sort(byOrder);
		const step = queue.shift() as Step;
		if (step.second >= end) continue;
		let resolved: ContestEvent[];
		let window = current.window;
		if (step.contest) {
			const rng = streams.get(step.contest) as Rng;
			if (!step.contest.due(current)) continue;
			resolved = step.contest.resolve(current, rng, step.second);
		} else {
			const rng = stream(CONVERSION_ID, step.second);
			({ events: resolved, window } = stepWindow(current, rng, step.second));
		}
		const clipped: MatchEvent[] = resolved
			.map((event) => ({ game, minute, ...event }))
			.filter((event) => event.second < end);
		const nexus = clipped.findIndex((e) => e.kind === "nexus");
		if (nexus >= 0) clipped.length = nexus + 1;
		const timed = withFirstTower(current, clipped).map((event) =>
			stampDrake(current, timeDeaths(current, event)),
		);
		const recorded = recordPlays(current, timed.map(recordMultikills));
		current = applyEvents(
			{ ...current, plays: recorded.plays },
			recorded.events,
		);
		events.push(...recorded.events);
		if (current.winner !== null) {
			end = recorded.events.find((e) => e.kind === "nexus")?.second ?? end;
		}
		if (!step.contest) current = { ...current, window };
		// What a siege of the nexus ends in (#1951).
		const siege = followSiege(current, recorded.events);
		current = { ...current, window: siege.window };
		if (siege.fight) {
			const { contest, second } = siege.fight;
			streams.set(contest, stream(contest.id, second));
			queue.push({ contest, id: contest.id, second });
		}
		schedule();
	}
	// Each player farms his experience for the seconds he was up (#338).
	const xp = earnFarm(state, current, events, minute, end);
	current = {
		...current,
		blue: { ...current.blue, xp: xp.blue },
		red: { ...current.red, xp: xp.red },
	};
	// A nexus at second 0 ends the game as the minute begins: nobody earned
	// that minute's passive income, as the players' stats count it.
	if (end === 0) current = unearned(current, state, earned);
	// What the minute earned is now the players' to spend on items.
	current = {
		...current,
		blue: { ...current.blue, banked: current.blue.paid },
		red: { ...current.red, banked: current.red.paid },
	};
	current = markConversion(current);
	// Stable: events of the same second keep the order they resolved in.
	events.sort((a, b) => a.second - b.second);
	return { state: current, events: markAces(state, events) };
}

/** `current` without the passive income each side earned from `before`. */
function unearned(
	current: MatchState,
	before: MatchState,
	earned: Record<"blue" | "red", MatchState["blue"]>,
): MatchState {
	const side = (which: "blue" | "red") => {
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

/**
 * Plays a whole game from `start`: it ends when a nexus falls, never at a set
 * minute. `watch` sees each minute with its events and the seconds played.
 */
function playMinutes(
	start: MatchState,
	contests: readonly Contest[],
	watch?: (
		state: MatchState,
		events: readonly MatchEvent[],
		elapsed: number,
	) => void,
) {
	let state = start;
	const events: MatchEvent[] = [];
	while (state.winner === null) {
		if (state.minute >= RUNAWAY) {
			throw new Error(`No nexus fell in ${RUNAWAY} minutes`);
		}
		const next = playMinute(state, contests);
		events.push(...next.events);
		state = next.state;
		const elapsed = state.winner
			? matchDuration(next.events.at(-1))
			: state.minute * 60;
		watch?.(state, next.events, elapsed);
	}
	return { state, events };
}

/**
 * Plays a whole game and keeps its map: `snapshots` is the map at the start
 * and after each minute (plan 09, Q4); the last one is the map as the nexus
 * falls: nothing rebuilds after (#1073).
 */
export function playMatch(setup: MatchSetup, contests: readonly Contest[]) {
	const start = createMatch(setup);
	const capture = trackSnapshots(start);
	const snapshots = [capture(start, [], 0)];
	const played = playMinutes(start, contests, (...minute) =>
		snapshots.push(capture(...minute)),
	);
	return { ...played, snapshots };
}

/** The game of `playMatch` for whoever does not read its map (#1751). */
export const playEvents = (setup: MatchSetup, contests: readonly Contest[]) =>
	playMinutes(createMatch(setup), contests);
