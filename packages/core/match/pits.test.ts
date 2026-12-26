import type { Drake, MatchEvent, PitTimers } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { max } from "../math";
import { objectiveContests } from "./contests/objectives";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, playMatch, playMinute } from "./loop";
import { pitTimers } from "./pits";
import { gameSecond } from "./player-state";
import { TODAY } from "./schedule";
import { applyEvents, createMatch, type MatchState } from "./state";

type Kind = PitTimers[keyof PitTimers]["objective"];

const PIT: Record<Kind, keyof PitTimers> = {
	dragon: "dragon",
	elder: "dragon",
	grub: "baron",
	herald: "baron",
	baron: "baron",
};
const THREE: Drake[] = ["cloud", "ocean", "ocean"];
const KINDS = Object.keys(PIT) as Kind[];

/**
 * Each pit's contest, in the order of `objectiveContests`. On the calendar of
 * before E1, so a contest is due whenever its pit is up: E1's draws the minutes
 * the grubs are fought (plan 45, #1395).
 */
const WINDOWS = objectiveContests(TODAY);

/** Each pit's contest, by its index in `WINDOWS`. */
const CONTEST_OF: Record<Kind, number> = {
	grub: 0,
	dragon: 1,
	herald: 2,
	baron: 3,
	elder: 4,
};

/** Whether the simulation lets `kind` be contested in the minute after `state`. */
const contestable = (state: MatchState, kind: Kind) =>
	WINDOWS[CONTEST_OF[kind]]?.due({
		...state,
		minute: state.minute + 1,
	}) ?? false;

const isObjective = (e: MatchEvent): e is MatchEvent & { kind: Kind } =>
	(KINDS as string[]).includes(e.kind);

/** Each minute of a game: the state it starts from and what happened in it. */
function minutesOf(seed: number) {
	let state = createMatch(matchSetup({ seed }));
	const minutes: { before: MatchState; events: MatchEvent[] }[] = [];
	while (state.winner === null) {
		const next = playMinute(state, MATCH_CONTESTS);
		minutes.push({ before: state, events: next.events });
		state = next.state;
	}
	return { minutes, end: state };
}

// The packaged rules: dragon 300 s and every 300 s from its take, grubs 480 s
// until 885 s, herald 900 s until 1185 s and only once, baron 1200 s and
// every 360 s from its take, the elder 360 s after the soul and after each
// take (#905). Each counts to its exact second (#904); minute m plays from
// second (m - 1) × 60.
const start = createMatch(matchSetup());
const at = (minute: number, change: Partial<MatchState> = {}): MatchState => ({
	...start,
	minute,
	...change,
});
const timers = (change: Partial<MatchState["objectives"]>) => ({
	objectives: { ...start.objectives, ...change },
});
const side = (change: Partial<MatchState["blue"]>) => ({
	blue: { ...start.blue, ...change },
});

describe("pit timers (#886)", () => {
	it("before the first dragon: the dragon, then the grubs until they leave", () => {
		expect(pitTimers(at(3))).toEqual({
			dragon: { objective: "dragon", at: 300, until: null },
			baron: { objective: "grub", at: 480, until: 885 },
		});
	});

	it("a dragon is up from its timer on; after one falls, from its respawn", () => {
		expect(pitTimers(at(6)).dragon).toEqual({
			objective: "dragon",
			at: 360,
			until: null,
		});
		// Taken at 6:40: back at 11:40.
		expect(pitTimers(at(8, timers({ dragon: 700 }))).dragon).toEqual({
			objective: "dragon",
			at: 700,
			until: null,
		});
	});

	it("with a soul the dragons end and the elder comes six minutes after it (#905)", () => {
		// Blue's fourth dragon at 18:20: the elder at 24:20.
		const soul = applyEvents(at(19, side({ drakes: THREE })), [
			{
				game: 1,
				minute: 19,
				second: 20,
				kind: "dragon",
				drake: "ocean",
				side: "blue",
				zone: "dragon-pit",
				kills: [],
				gold: { blue: 0, red: 0 },
				chance: 5000,
				causes: [],
			},
		]);
		expect(pitTimers({ ...soul, minute: 19 }).dragon).toEqual({
			objective: "elder",
			at: 1460,
			until: null,
		});
		expect(pitTimers({ ...soul, minute: 26 }).dragon).toMatchObject({
			objective: "elder",
			at: 1560,
		});
		// Taken at 31:30: back at 37:30.
		expect(
			pitTimers({ ...soul, minute: 32, ...timers({ elder: 2250 }) }).dragon,
		).toMatchObject({ objective: "elder", at: 2250 });
	});

	it("with three dragons each the dragons go on and no elder comes", () => {
		const level = {
			...side({ drakes: THREE }),
			red: { ...start.red, drakes: THREE },
		};
		expect(pitTimers(at(50, level)).dragon).toMatchObject({
			objective: "dragon",
		});
	});

	it("the grubs give way to the herald once taken or gone", () => {
		expect(pitTimers(at(10)).baron).toEqual({
			objective: "grub",
			at: 600,
			until: 885,
		});
		expect(pitTimers(at(9, side({ grubs: 3 }))).baron).toEqual({
			objective: "herald",
			at: 900,
			until: 1185,
		});
		expect(pitTimers(at(15)).baron).toEqual({
			objective: "herald",
			at: 900,
			until: 1185,
		});
	});

	it("the herald gives way to the baron, which respawns after each one", () => {
		// One herald a game: taken, the baron comes next (#904).
		expect(pitTimers(at(16, side({ heralds: 1 }))).baron).toEqual({
			objective: "baron",
			at: 1200,
			until: null,
		});
		expect(pitTimers(at(20)).baron.objective).toBe("baron");
		// Taken at 24:30: back at 30:30.
		expect(pitTimers(at(25, timers({ baron: 1830 }))).baron).toEqual({
			objective: "baron",
			at: 1830,
			until: null,
		});
	});

	it("over seeded games, is up exactly when the objective can be contested and none comes earlier", async () => {
		await fc.assert(
			fc.property(fc.integer({ min: 0, max: 100_000 }), (seed) => {
				const { minutes, end } = minutesOf(seed);
				const { snapshots } = playMatch(matchSetup({ seed }), MATCH_CONTESTS);
				minutes.forEach(({ before, events }, index) => {
					const pits = pitTimers(before);
					// The map the screen reads carries the same timers.
					expect(snapshots[index]?.pits).toEqual(pits);
					for (const pit of ["dragon", "baron"] as const) {
						const timer = pits[pit];
						// Up if it spawns before the next minute ends.
						const up = timer.at < (before.minute + 1) * 60;
						expect(contestable(before, timer.objective)).toBe(up);
						// Nothing else in the pit can be contested meanwhile.
						for (const kind of KINDS) {
							if (PIT[kind] === pit && kind !== timer.objective) {
								expect(contestable(before, kind)).toBe(false);
							}
						}
						// Unless the pit changes first, the timer is when it comes.
						const due = minutes.findIndex(
							(m) => (m.before.minute + 1) * 60 > timer.at,
						);
						const changed = minutes
							.slice(index, due < 0 ? undefined : due)
							.some((m) =>
								m.events.some((e) => isObjective(e) && PIT[e.kind] === pit),
							);
						const later = minutes[due]?.before;
						if (!up && !changed && later) {
							expect(pitTimers(later)[pit]).toEqual({
								...timer,
								at: max(timer.at, later.minute * 60),
							});
						}
					}
					events.filter(isObjective).forEach((e) => {
						const timer = pits[PIT[e.kind]];
						// Nothing changes a pit within a minute: the elder comes six
						// minutes after the soul (#905).
						expect(timer.objective).toBe(e.kind);
						expect(gameSecond(e.minute, e.second)).toBeGreaterThanOrEqual(
							timer.at,
						);
					});
				});
				expect(snapshots.at(-1)?.pits).toEqual(pitTimers(end));
			}),
			{ numRuns: 40 },
		);
	}, 60_000);
});
