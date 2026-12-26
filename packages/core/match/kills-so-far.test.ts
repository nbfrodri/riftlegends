import type { Side } from "@rift-legends/contracts";
import { ROLES } from "@rift-legends/contracts";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { CONTEST_IDS, SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import { attribute } from "./attribution/attribute";
import type { Contest, ContestEvent } from "./contests/contest";
import { FIGHT_CONTEST } from "./contests/fights";
import { withGankTrades } from "./contests/gank-trades";
import { laneContests } from "./contests/lane";
import { withRoams } from "./contests/roam";
import { matchSetup } from "./fixtures/setup";
import { VARIABLE } from "./schedule";
import { createMatch, type MatchState } from "./state";

// #1927: the next killer of a side is drawn by the kills each player already
// has, those of the same fight, gank or roam included, as the pros' table
// counts them (`timelines.json`, `kills.weights`). This reads the state that
// reaches each draw, so it needs no statistics.

vi.mock(import("./attribution/attribute"), async (importOriginal) => {
	const original = await importOriginal();
	return { ...original, attribute: vi.fn(original.attribute) };
});
const draws = vi.mocked(attribute).mock;

const SEEDS = 600;
type Draw = Parameters<typeof attribute>;

/** The match of each seed before its first minute. */
let matches: readonly MatchState[];
beforeAll(() => {
	matches = Array.from({ length: SEEDS }, (_, seed) =>
		createMatch(matchSetup({ seed })),
	);
});

/** Two kills each before the contest, but for one player who has none. */
function start(minute: number, match: MatchState): MatchState {
	const players = (["blue", "red"] as const).flatMap((side) =>
		ROLES.map((role) => match.context[side].players[role]),
	);
	return {
		...match,
		minute,
		plays: {
			...match.plays,
			kills: new Map(players.slice(1).map((id) => [id, 2])),
		},
	};
}

/** `contest` at second 20 of `minute`, on `SEEDS` seeds, with its draws. */
function play(contest: Contest, minute: number) {
	return matches.map((match, seed) => {
		const state = start(minute, match);
		draws.calls.length = 0;
		const events = contest.resolve(
			state,
			createRng(deriveSeed(seed, SCOPES.match, 1, minute, contest.id)),
			20,
		);
		return { state, events, calls: draws.calls.map((call): Draw => [...call]) };
	});
}

/** Who took each kill of `side` in `events`, in the order they fell. */
function killers(
	state: MatchState,
	events: readonly ContestEvent[],
	side: Side,
) {
	const ours = Object.values(state.context[side].players);
	return events
		.flatMap((e) =>
			e.kills.map((k) => ({
				killer: k.killer,
				at: e.second + (k.fightSecond ?? 0),
			})),
		)
		.filter(({ killer }) => ours.includes(killer))
		.sort((a, b) => a.at - b.at)
		.map(({ killer }) => killer);
}

/** The kills each player of `side` has in `state`, plus those of `taken`. */
const count = (state: MatchState, side: Side, taken: readonly string[] = []) =>
	ROLES.map((role) => {
		const id = state.context[side].players[role];
		return (
			(state.plays.kills.get(id) ?? 0) + taken.filter((k) => k === id).length
		);
	});

/** Checks the draws of `side` against its kills, after those of `before`. */
function check(
	state: MatchState,
	calls: readonly Draw[],
	before: readonly ContestEvent[],
	after: readonly ContestEvent[],
) {
	let later = 0;
	for (const side of ["blue", "red"] as const) {
		const had = killers(state, before, side);
		const got = killers(state, after, side);
		const own = calls.filter((call) => call[1] === side);
		expect(own).toHaveLength(got.length);
		own.forEach(([seen], i) => {
			const taken = [...had, ...got.slice(0, i)];
			if (taken.length > 0) later++;
			expect(count(seen, side)).toEqual(count(state, side, taken));
		});
	}
	return later;
}

function laneContest(id: number): Contest {
	const contest = laneContests(VARIABLE).find((c) => c.id === id);
	if (!contest) throw new Error(`No contest ${id}`);
	return contest;
}

describe("the kills of a contest count for its next killer", () => {
	it("each kill of a fight knows its side's earlier ones, also in a rampage", () => {
		let later = 0;
		let rampages = 0;
		for (const { state, events, calls } of play(FIGHT_CONTEST, 30)) {
			later += check(state, calls, [], events);
			for (const side of ["blue", "red"] as const) {
				const took = killers(state, events, side);
				if (took.length > 3 && new Set(took).size === 1) rampages++;
			}
		}
		expect(later).toBeGreaterThan(50);
		expect(rampages).toBeGreaterThan(0);
	});

	it("each trade of a gank knows the gank's kill and the trades before", () => {
		let later = 0;
		const gank = withGankTrades(laneContest(CONTEST_IDS.gank));
		for (const { state, events, calls } of play(gank, 8))
			later += check(
				state,
				calls.filter(([, , , slot]) => slot.contest === CONTEST_IDS.gankTrade),
				events.filter((e) => e.kind !== "fight"),
				events.filter((e) => e.kind === "fight"),
			);
		expect(later).toBeGreaterThan(20);
	});

	it("the kill of a roam knows the one it follows", () => {
		let later = 0;
		const roam = withRoams(laneContest(CONTEST_IDS.gank));
		for (const { state, events, calls } of play(roam, 8))
			later += check(
				state,
				calls.filter(([, , engagement]) => engagement.kind === "roam"),
				events.filter((e) => e.kind !== "roam"),
				events.filter((e) => e.kind === "roam"),
			);
		expect(later).toBeGreaterThan(5);
	});
});
