import type { MatchEvent, PitTimers } from "@rift-legends/contracts";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { grubUp, objectiveUp } from "./contests/objectives";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, playMatch, playMinute } from "./loop";
import { gameSecond } from "./player-state";
import { pitTimers } from "./pits";
import { createMatch, type MatchState } from "./state";

type Kind = PitTimers[keyof PitTimers]["objective"];

const PIT: Record<Kind, keyof PitTimers> = {
	dragon: "dragon",
	elder: "dragon",
	grub: "baron",
	herald: "baron",
	baron: "baron",
};
const KINDS = Object.keys(PIT) as Kind[];

/** Whether the simulation lets `kind` be contested in the minute after `state`. */
const contestable = (state: MatchState, kind: Kind) => {
	const next = { ...state, minute: state.minute + 1 };
	return kind === "grub" ? grubUp(next) : objectiveUp(next, kind);
};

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

// The packaged rules: dragon 300 s and every 300 s, grubs 480 s until 885 s,
// herald 900 s, baron 1200 s and every 360 s, elder 2100 s. The simulation
// rounds each up to its minute and plays minute m from second (m - 1) × 60.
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
			dragon: { objective: "dragon", at: 240, until: null },
			baron: { objective: "grub", at: 420, until: 840 },
		});
	});

	it("a dragon is up from its timer on; after one falls, from its respawn", () => {
		expect(pitTimers(at(6)).dragon).toEqual({
			objective: "dragon",
			at: 360,
			until: null,
		});
		// Taken in minute 7: back in minute 12, which starts at 11:00.
		expect(pitTimers(at(8, timers({ dragon: 12 }))).dragon).toEqual({
			objective: "dragon",
			at: 660,
			until: null,
		});
	});

	it("with a soul the dragons end and the elder comes at its own timer", () => {
		const soul = side({ dragons: 4 });
		expect(pitTimers(at(26, soul)).dragon).toEqual({
			objective: "elder",
			at: 2040,
			until: null,
		});
		expect(pitTimers(at(40, soul)).dragon).toMatchObject({
			objective: "elder",
			at: 2400,
		});
		expect(
			pitTimers(at(45, { ...soul, ...timers({ elder: 47 }) })).dragon,
		).toMatchObject({ objective: "elder", at: 2760 });
	});

	it("the grubs give way to the herald once taken or gone", () => {
		expect(pitTimers(at(10)).baron).toEqual({
			objective: "grub",
			at: 600,
			until: 840,
		});
		expect(pitTimers(at(9, side({ grubs: 3 }))).baron).toEqual({
			objective: "herald",
			at: 840,
			until: 1140,
		});
		expect(pitTimers(at(15)).baron).toEqual({
			objective: "herald",
			at: 900,
			until: 1140,
		});
	});

	it("the herald gives way to the baron, which respawns after each one", () => {
		// Taken in minute 16: it would be back after the baron comes.
		expect(pitTimers(at(16, timers({ herald: 22 }))).baron).toEqual({
			objective: "baron",
			at: 1140,
			until: null,
		});
		expect(pitTimers(at(20)).baron.objective).toBe("baron");
		expect(pitTimers(at(25, timers({ baron: 31 }))).baron).toEqual({
			objective: "baron",
			at: 1800,
			until: null,
		});
	});

	it("over seeded games, is up exactly when the objective can be contested and none comes earlier", () => {
		fc.assert(
			fc.property(fc.integer({ min: 0, max: 100_000 }), (seed) => {
				const { minutes, end } = minutesOf(seed);
				const { snapshots } = playMatch(matchSetup({ seed }), MATCH_CONTESTS);
				minutes.forEach(({ before, events }, index) => {
					const pits = pitTimers(before);
					// The map the screen reads carries the same timers.
					expect(snapshots[index]?.pits).toEqual(pits);
					for (const pit of ["dragon", "baron"] as const) {
						const timer = pits[pit];
						const up = timer.at <= before.minute * 60;
						expect(contestable(before, timer.objective)).toBe(up);
						// Nothing else in the pit can be contested meanwhile.
						for (const kind of KINDS) {
							if (PIT[kind] === pit && kind !== timer.objective) {
								expect(contestable(before, kind)).toBe(false);
							}
						}
						// Unless the pit changes first, the timer is when it comes.
						const due = minutes.findIndex(
							(m) => m.before.minute * 60 >= timer.at,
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
								at: later.minute * 60,
							});
						}
					}
					events.filter(isObjective).forEach((e, i, taken) => {
						const timer = pits[PIT[e.kind]];
						if (timer.objective === e.kind) {
							expect(gameSecond(e.minute, e.second)).toBeGreaterThanOrEqual(
								timer.at,
							);
						} else {
							// Only the soul changes a pit within a minute: its dragon
							// lets the window after a fight go for the elder.
							expect(e.kind).toBe("elder");
							expect(taken.slice(0, i).some((t) => t.kind === "dragon")).toBe(
								true,
							);
						}
					});
				});
				expect(snapshots.at(-1)?.pits).toEqual(pitTimers(end));
			}),
			{ numRuns: 40 },
		);
	}, 60_000);
});
