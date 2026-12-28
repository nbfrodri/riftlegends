import type { MatchEvent } from "@rift-legends/contracts";
import { max } from "../math";
import { int } from "../rng/helpers";
import { CONTEST_IDS, SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng, type Rng } from "../rng/streams";
import { withChoices } from "./choices";
import { closeGame } from "./contests/closing";
import {
	type Contest,
	type ContestEvent,
	windowSecond,
} from "./contests/contest";
import { CONVERSION_ID, stepWindow } from "./contests/conversion";
import { DIVE_CONTEST } from "./contests/dive";
import { EARLY_PLATE_CONTESTS } from "./contests/early-plates";
import { FIGHT_CONTEST } from "./contests/fights";
import { withGankTrades } from "./contests/gank-trades";
import { huntContest } from "./contests/hunt";
import { INVADE_CONTEST } from "./contests/invade";
import { LANE_CONTESTS, laneContests } from "./contests/lane";
import { withDefence } from "./contests/nexus-defence";
import { followSiege, withNexusSiege } from "./contests/nexus-siege";
import { objectiveContests } from "./contests/objectives";
import { pickBaron } from "./contests/pick-baron";
import { withRoams } from "./contests/roam";
import { SIEGE_CONTESTS } from "./contests/siege";
import { STRUCTURE_CONTESTS } from "./contests/structures";
import { markUnderTower } from "./contests/under-tower";
import { markStates } from "./ended-marks";
import { gameSecond } from "./player-state";
import { type Calendar, VARIABLE } from "./schedule";
import { trackSnapshots } from "./snapshot";
import { createMatch, type MatchSetup, type MatchState } from "./state";
import {
	closeMinute,
	openMinute,
	type PlayedMinute,
	tell,
	withoutLateKills,
} from "./telling";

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
		...(calendar.sieges ? [...EARLY_PLATE_CONTESTS, ...SIEGE_CONTESTS] : []),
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
 * a time, and may go on into the next minute (#530). A kill of a fight can
 * still come after the nexus, which falls once the fight is told:
 * `playMinutes` takes it back (`withoutLateKills`).
 */
export function playMinute(
	state: MatchState,
	contests: readonly Contest[],
): PlayedMinute {
	const { seed, game } = state.context;
	const minute = state.minute + 1;
	const start = gameSecond(minute, 0);
	let current = openMinute(state);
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
	const steps: MatchEvent[][] = [];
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
		let left = current.window;
		if (step.contest) {
			const rng = streams.get(step.contest) as Rng;
			if (!step.contest.due(current)) continue;
			resolved = step.contest.resolve(current, rng, step.second);
		} else {
			const rng = stream(CONVERSION_ID, step.second);
			({ events: resolved, window: left } = stepWindow(
				current,
				rng,
				step.second,
			));
		}
		const clipped: MatchEvent[] = withDefence(current, resolved)
			.map((event) => ({ game, minute, ...event }))
			.filter((event) => event.second < end);
		const nexus = clipped.findIndex((e) => e.kind === "nexus");
		if (nexus >= 0) clipped.length = nexus + 1;
		const told = tell(current, clipped);
		current = told.state;
		steps.push(clipped);
		events.push(...told.events);
		if (current.winner !== null) {
			end = told.events.find((e) => e.kind === "nexus")?.second ?? end;
		}
		if (!step.contest) current = { ...current, window: left };
		// What a siege of the nexus ends in (#1951), and the winner of a fight
		// who ends the game or, after a lone kill, who goes for the baron (#2073).
		current = withChoices(current, told.events);
		const siege = followSiege(current, told.events);
		current = { ...current, window: siege.window };
		const window =
			closeGame(current, told.events) ?? pickBaron(current, told.events);
		current = { ...current, window };
		if (siege.fight) {
			const { contest, second } = siege.fight;
			streams.set(contest, stream(contest.id, second));
			queue.push({ contest, id: contest.id, second });
		}
		schedule();
	}
	return { ...closeMinute(state, current, events, end), steps, end };
}

/**
 * Plays a whole game from `start`: it ends when a nexus falls, never at a set
 * minute. `watch` sees each minute, once the game is over, with its events and
 * the seconds played.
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
	const played: PlayedMinute[] = [];
	let state = start;
	while (state.winner === null) {
		if (state.minute >= RUNAWAY) {
			throw new Error(`No nexus fell in ${RUNAWAY} minutes`);
		}
		const next = playMinute(state, contests);
		played.push(next);
		state = next.state;
	}
	const minutes = withoutLateKills(start, played);
	for (const { state: ended, events } of minutes) {
		const elapsed = ended.winner
			? matchDuration(events.at(-1))
			: ended.minute * 60;
		watch?.(ended, events, elapsed);
	}
	return {
		state: minutes.at(-1)?.state ?? start,
		events: minutes.flatMap(({ events }) => events),
		/** The states at the marks `match.ended` keeps (#1332). */
		marked: markStates(minutes),
	};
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
