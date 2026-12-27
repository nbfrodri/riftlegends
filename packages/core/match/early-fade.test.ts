import { ROLES, type Role, type Side } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { edge } from "./contests/edge";
import { earlyFade, markConversion } from "./early-fade";
import { TEMPLATES, withIdentities } from "./fixtures/identities";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, playMinute } from "./loop";
import { createMatch, type MatchState } from "./state";

// V2 (plan 08, #354): an early composition that did not turn its window into
// gold by minute 20 loses strength until minute 30.

const { earlyFadeFrom, earlyFadeTo, earlyFadePoints, earlyConvertLead } =
	matchSetup().match.rules;

/** A template with `count` early champions; the rest peak in the mid game. */
const early = (count: number) =>
	Object.fromEntries(
		ROLES.slice(0, count).map((role) => [role, { power: "early" }]),
	) as Partial<Record<Role, { power: "early" }>>;

const game = (blue: number, red = 0): MatchState =>
	createMatch(withIdentities(matchSetup(), early(blue), early(red)));

const at = (state: MatchState, minute: number): MatchState => ({
	...state,
	minute,
});

/** The same state with this gold for each player of a side. */
const paid = (state: MatchState, blue: number, red: number): MatchState => ({
	...state,
	blue: { ...state.blue, paid: ROLES.map(() => blue) },
	red: { ...state.red, paid: ROLES.map(() => red) },
});

/** Blue's points of `earlyFade`: negative when blue fades. */
const fade = (state: MatchState) =>
	earlyFade(state).reduce((sum, { points }) => sum + points, 0);

const settled = (state: MatchState, minute = earlyFadeFrom) =>
	markConversion(at(state, minute)).converted;

describe("V2 · the conversion is settled at the end of minute 20", () => {
	it("converts from the relative lead of the rules, and not one unit under it", () => {
		// 5,250 against 4,750 is exactly 500 per 10,000 of both.
		expect(earlyConvertLead).toBe(500);
		expect(settled(paid(game(5), 5250, 4750))).toEqual({
			blue: true,
			red: false,
		});
		expect(settled(paid(game(5), 5249, 4751))).toEqual({
			blue: false,
			red: false,
		});
	});

	it("reads the same for red", () => {
		expect(settled(paid(game(0, 5), 4750, 5250))).toEqual({
			blue: false,
			red: true,
		});
	});

	it("converts nobody without gold", () => {
		expect(settled(paid(game(5), 0, 0))).toEqual({ blue: false, red: false });
	});

	it("looks at no other minute, so later gold neither saves nor condemns", () => {
		const rich = paid(game(5), 9000, 3000);
		for (const minute of [earlyFadeFrom - 1, earlyFadeFrom + 1])
			expect(settled(rich, minute)).toEqual({ blue: false, red: false });
		const kept = paid(markConversion(at(rich, earlyFadeFrom)), 3000, 9000);
		const later = markConversion(at(kept, earlyFadeTo));
		expect(later.converted.blue).toBe(true);
		expect(fade(later)).toBe(0);
	});

	it("is settled by the game itself with the gold of the minute's end", () => {
		for (const seed of [1, 2, 3, 4, 5, 6]) {
			let state = createMatch(
				withIdentities(matchSetup({ seed }), early(5), {}),
			);
			while (state.minute < earlyFadeFrom)
				state = playMinute(state, MATCH_CONTESTS).state;
			expect(state.converted).toEqual(settled(state));
		}
	});
});

describe("V2 · the fade of an early composition", () => {
	it("grows in a straight line from minute 20 to minute 30 and stays", () => {
		const state = game(5);
		const full = 5 * earlyFadePoints;
		const tenth = full / (earlyFadeTo - earlyFadeFrom);
		expect(fade(at(state, earlyFadeFrom))).toBe(0);
		expect(fade(at(state, earlyFadeFrom + 1))).toBe(-tenth);
		expect(fade(at(state, earlyFadeFrom + 5))).toBe(-5 * tenth);
		expect(fade(at(state, earlyFadeTo))).toBe(-full);
		expect(fade(at(state, earlyFadeTo + 15))).toBe(-full);
	});

	it("counts each early champion of a mixed draft, with or without a plan", () => {
		for (const count of [0, 1, 2, 3, 4, 5])
			expect(fade(at(game(count), earlyFadeTo)) + count * earlyFadePoints).toBe(
				0,
			);
	});

	it("leaves mid and late compositions alone", () => {
		const state = createMatch(
			withIdentities(matchSetup(), TEMPLATES.lateScaling, TEMPLATES.none),
		);
		expect(earlyFade(at(state, earlyFadeTo))).toEqual([]);
	});

	it("never grows back, never passes its cap and mirrors for the other side", async () => {
		const count = fc.integer({ min: 0, max: 5 });
		const minute = fc.integer({ min: 1, max: 60 });
		const converted = fc.record({ blue: fc.boolean(), red: fc.boolean() });
		await fc.assert(
			fc.property(count, count, minute, converted, (blue, red, m, done) => {
				const state = { ...at(game(blue, red), m), converted: done };
				const mirror = {
					...at(game(red, blue), m),
					converted: { blue: done.red, red: done.blue },
				};
				expect(fade(mirror) + fade(state)).toBe(0);
				const alone = (side: Side) =>
					fade({
						...state,
						converted: { blue: side !== "blue", red: side !== "red" },
					});
				expect(alone("blue")).toBeLessThanOrEqual(0);
				expect(alone("red")).toBeGreaterThanOrEqual(0);
				expect(-alone("blue")).toBeLessThanOrEqual(blue * earlyFadePoints);
				const next = { ...state, minute: m + 1 };
				expect(
					fade({ ...next, converted: { blue: false, red: true } }),
				).toBeLessThanOrEqual(alone("blue"));
			}),
			{ numRuns: 60 },
		);
	});
});

describe("V2 · what the contests say", () => {
	it.each(["fight", "objective", "siege"] as const)(
		"a %s names the fade once and gives blue less",
		(contest) => {
			const state = at(game(5), earlyFadeTo);
			const faded = edge(state, contest);
			expect(faded.causes.filter(({ key }) => key === "earlyFade")).toEqual([
				{ key: "earlyFade", points: -5 * earlyFadePoints },
			]);
			const kept = edge(
				{ ...state, converted: { blue: true, red: false } },
				contest,
			);
			expect(kept.causes.some(({ key }) => key === "earlyFade")).toBe(false);
			expect(faded.blue).toBeLessThan(kept.blue);
		},
	);

	it("says nothing before the fade starts", () => {
		expect(
			edge(at(game(5), earlyFadeFrom), "fight").causes.some(
				({ key }) => key === "earlyFade",
			),
		).toBe(false);
	});
});
