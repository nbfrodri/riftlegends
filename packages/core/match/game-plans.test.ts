import type { Side } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createRng } from "../rng/streams";
import { scenario } from "./calibration/scenarios";
import { type GamePlan, PLAYS } from "./composition/plans";
import { fightChance, fightPlay } from "./contests/fights";
import { HUNT_CONTEST, huntChance } from "./contests/hunt";
import { objectiveBonuses } from "./contests/objectives";
import { TEMPLATES, withIdentities } from "./fixtures/identities";
import { fightInitiator, plannedChance, startChance } from "./initiative";
import { MATCH_CONTESTS, playMatch, playMinute } from "./loop";
import { gameSecond } from "./player-state";
import { createMatch, type MatchState } from "./state";
import { withoutLateKills } from "./telling";

// Plan 08 (#355): the composition decides the plays. What each identity goes
// for is in `composition/plans.test.ts`; the mix of whole games, in K10 (`calibration/play-mix.test.ts`).

// Independent of the identities and their weight table.
const neutral = Object.fromEntries(
	PLAYS.map((play) => [play, { early: 10_000, mid: 10_000, late: 10_000 }]),
) as GamePlan;
const setupOf = (
	seed: number,
	blue: keyof typeof TEMPLATES,
	red: keyof typeof TEMPLATES,
) =>
	withIdentities(scenario(0, seed, "control"), TEMPLATES[blue], TEMPLATES[red]);
const at = (state: MatchState, minute: number): MatchState => ({
	...state,
	minute,
});
const withoutPlans = (state: MatchState): MatchState => ({
	...state,
	context: { ...state.context, plans: { blue: neutral, red: neutral } },
});

describe("J4 · neutral plans change nothing", () => {
	it.each(Array.from({ length: 20 }, (_, seed) => seed))(
		"two teams without an identity bring no plan to any play (seed %i)",
		(seed) => {
			const setup = setupOf(seed, "none", "none");
			const { events, state } = playMatch(setup, MATCH_CONTESTS);
			const start = withoutPlans(createMatch(setup));
			let reference = start;
			const played = [];
			while (reference.minute < state.minute && !reference.winner) {
				const next = playMinute(reference, MATCH_CONTESTS);
				played.push(next);
				reference = next.state;
			}
			// As `playMatch`: no kill of the last fight comes after the nexus.
			const expected = withoutLateKills(start, played);
			expect(events).toStrictEqual(expected.flatMap((m) => m.events));
			expect(
				events.flatMap((e) => e.causes).filter((c) => c.key === "gamePlan"),
			).toEqual([]);
		},
	);

	it("keeps the original fractional fight chance with neutral weights", () => {
		const state = createMatch(setupOf(1, "none", "none"));
		expect(plannedChance(state, "fight", 2345.67)).toBe(2345.67);
	});

	it("two equal plans leave who imposes each play as it was", () => {
		const state = at(createMatch(setupOf(1, "collapse", "collapse")), 20);
		for (const chance of [1000, 5000, 8000])
			expect(startChance(state, "engage", chance)).toBe(chance);
	});
});

describe("J1 · the plan moves how often each play comes", () => {
	it.each([
		[13, 59, 10_000],
		[14, 0, 9500],
		[25, 59, 9500],
		[26, 0, 11_000],
	])(
		"uses elapsed time at %i:%i for scaling fights",
		(minutes, second, weight) => {
			const state = at(
				createMatch(setupOf(1, "lateScaling", "lateScaling")),
				minutes + 1,
			);
			expect(gameSecond(state.minute, second)).toBe(minutes * 60 + second);
			expect(plannedChance(state, "fight", 5000)).toBe(weight / 2);
		},
	);

	it("bounds boosted fight chances at certainty", () => {
		const state = at(createMatch(setupOf(1, "collapse", "collapse")), 20);
		expect(plannedChance(state, "objectiveFight", 9608.5)).toBe(10_000);
	});

	it("returns integral odds when moving a fractional fight chance", async () => {
		const state = at(createMatch(setupOf(1, "collapse", "collapse")), 20);
		await fc.assert(
			fc.property(fc.integer({ min: 0, max: 1_000_000 }), (n) => {
				const chance = plannedChance(state, "fight", n / 100);
				expect(Number.isInteger(chance)).toBe(true);
				expect(chance).toBeGreaterThanOrEqual(0);
				expect(chance).toBeLessThanOrEqual(10_000);
			}),
		);
	});

	const late = (blue: keyof typeof TEMPLATES) =>
		at(createMatch(setupOf(1, blue, "none")), 20);

	it("picks hunt more and front-to-back less than a team without a plan", () => {
		const base = huntChance(late("none"));
		expect(huntChance(late("ambush"))).toBeGreaterThan(base);
		expect(huntChance(late("backline"))).toBeLessThan(base);
	});

	// #2022: who catches whom is the players', whoever looks for the hunt.
	it.each([
		["ambush", "blue", "more"],
		["ambush", "red", "more"],
		["backline", "blue", "fewer"],
		["backline", "red", "fewer"],
	] as const)(
		"%s on %s brings %s hunts and never moves who wins them",
		(identity, side, count) => {
			const setup =
				side === "blue"
					? setupOf(1, identity, "none")
					: setupOf(1, "none", identity);
			const planned = at(createMatch(setup), 20);
			const neither = withoutPlans(planned);
			const hunt = (state: MatchState, seed: number) =>
				HUNT_CONTEST.resolve(
					{ ...state, context: { ...state.context, seed } },
					createRng(seed),
					30,
				);
			let hunts = 0;
			let base = 0;
			for (let seed = 0; seed < 2000; seed++) {
				const mine = hunt(planned, seed);
				const reference = hunt(neither, seed);
				hunts += mine.length;
				base += reference.length;
				if (mine.length === reference.length) expect(mine).toEqual(reference);
			}
			expect(base).toBeGreaterThan(200);
			if (count === "more") expect(hunts).toBeGreaterThan(base);
			else expect(hunts).toBeLessThan(base);
		},
	);

	it("engage fights more than poke, and most with an objective up", () => {
		const now = gameSecond(20, 30);
		const chance = (id: "collapse" | "siege", up: boolean) => {
			const state = late(id);
			const none = { dragon: 9999, herald: 9999, baron: 9999, elder: 9999 };
			const seen = up
				? state
				: { ...state, objectives: { ...state.objectives, ...none } };
			const play = fightPlay(seen, now);
			expect(play).toBe(up ? "objectiveFight" : "fight");
			return plannedChance(seen, play, fightChance(seen, now));
		};
		expect(chance("collapse", false)).toBeGreaterThan(chance("siege", false));
		expect(chance("collapse", true)).toBeGreaterThan(chance("collapse", false));
	});

	it("scaling concedes the early pits and takes them back after 26:00", () => {
		const state = createMatch(setupOf(1, "lateScaling", "none"));
		const points = (minute: number) =>
			objectiveBonuses(at(state, minute), "dragon", gameSecond(minute, 0))
				.blue.filter((c) => c.key === "gamePlan")
				.reduce((sum, c) => sum + c.points, 0);
		expect(points(8)).toBeLessThan(0);
		expect(points(30)).toBeGreaterThan(0);
	});
});

describe("J2 · who starts a fight", () => {
	const start = at(createMatch(setupOf(1, "collapse", "siege")), 20);
	const seeded = (state: MatchState, seed: number): MatchState => ({
		...state,
		context: { ...state.context, seed },
	});
	const starts = (state: MatchState, chance: number) =>
		Array.from({ length: 2000 }, (_, seed) =>
			fightInitiator(seeded(state, seed), chance),
		).filter((side) => side === "blue").length / 20;

	it("the team that looks for it, and more when the state favours it too", () => {
		// 170 against 60: 74 % of the level fights.
		expect(starts(start, 5000)).toBeGreaterThan(70);
		expect(starts(start, 5000)).toBeLessThan(78);
		expect(starts(start, 2000)).toBeLessThan(starts(start, 5000));
		expect(starts(withoutPlans(start), 5000)).toBeGreaterThan(46);
		expect(starts(withoutPlans(start), 5000)).toBeLessThan(54);
	});

	it("every fight says who started it, and that never moves who wins it", () => {
		const outcome = (state: MatchState) =>
			playMinute(state, MATCH_CONTESTS).events.filter(
				(e) => e.kind === "fight",
			);
		const starters = new Set<Side | undefined>();
		let fights = 0;
		for (let seed = 0; seed < 300; seed++) {
			const state = seeded(start, seed);
			const { plans } = state.context;
			const swapped = {
				...state,
				context: {
					...state.context,
					plans: {
						blue: { ...plans.blue, engage: plans.red.engage },
						red: { ...plans.red, engage: plans.blue.engage },
					},
				},
			};
			const mine = outcome(state);
			const theirs = outcome(swapped);
			fights += mine.length;
			for (const fight of mine) starters.add(fight.initiator);
			const strip = ({ initiator: _, ...fight }: (typeof mine)[number]) =>
				fight;
			expect(mine.map(strip)).toEqual(theirs.map(strip));
		}
		expect(fights).toBeGreaterThan(20);
		expect([...starters].sort()).toEqual(["blue", "red"]);
	});
});
