import type { Side } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { SCALE } from "../../math";
import { withBaron } from "../fixtures/baron";
import { matchSetup } from "../fixtures/setup";
import { gameSecond, minuteOfSecond } from "../player-state";
import { createMatch, type MatchState } from "../state";
import { HELD } from "./baron-hold";
import { edge } from "./edge";
import { goldLead } from "./gold";

/** The second blue's baron fell; its buff lasts three minutes. */
const FELL = gameSecond(25, 0);
const five = (gold: number) => [gold, gold, gold, gold, gold];

/** The state at `at`, blue `percent` ahead of the gold of both and `holder`, if any, with the baron of 25:00. */
function held(at: number, percent = 0, holder: Side | null = "blue") {
	const minute = minuteOfSecond(at);
	const start = createMatch(matchSetup());
	const ahead = 100 * percent;
	const state: MatchState = {
		...start,
		minute,
		blue: { ...start.blue, paid: five(10_000 + ahead) },
		red: { ...start.red, paid: five(10_000 - ahead) },
	};
	if (!holder) return state;
	const on = withBaron(state, 28);
	return holder === "blue"
		? on
		: {
				...on,
				blue: { ...on.blue, buffs: state.blue.buffs },
				red: { ...on.red, buffs: on.blue.buffs },
			};
}
const fight = (state: MatchState, at: number) =>
	edge(state, "fight", {}, undefined, at);
const pointsOf = (state: MatchState, at: number, cause: "baron" | "gold") =>
	fight(state, at)
		.causes.filter(({ key }) => key === cause)
		.map(({ points }) => points);

describe("a fight with a baron on (#2069)", () => {
	const at = FELL + 60;

	it("helps its holder, blue or red, with one line of its own", () => {
		expect(pointsOf(held(at), at, "baron")).toEqual([HELD.points]);
		expect(pointsOf(held(at, 0, "red"), at, "baron")).toEqual([-HELD.points]);
		const none = fight(held(at, 0, null), at).blue;
		expect(fight(held(at), at).blue).toBeGreaterThan(none);
		expect(fight(held(at, 0, "red"), at).blue).toBeLessThan(none);
	});

	it("with level gold its holder wins 60 to 75 % of them", () => {
		// The mean of both holders: the two teams of the fixture are not equal.
		const blue = fight(held(at), at).blue;
		const red = SCALE - fight(held(at, 0, "red"), at).blue;
		const wins = (blue + red) / 2;
		expect(wins).toBeGreaterThanOrEqual(6000);
		expect(wins).toBeLessThanOrEqual(7500);
	});

	it("makes the gold tell less who wins, told as one line", () => {
		for (const percent of [-6, 3]) {
			const state = held(at, percent);
			const usual = goldLead(
				state.blue.paid,
				state.red.paid,
				state.context.rules,
				"fight",
			);
			const [points = 0, ...others] = pointsOf(state, at, "gold");
			expect(others).toEqual([]);
			expect(points / usual).toBeCloseTo(HELD.gold / SCALE, 3);
			expect(pointsOf(held(at, percent, null), at, "gold")).toEqual([usual]);
		}
		expect(HELD.gold).toBeLessThan(SCALE);
	});

	it("lasts from the second it falls to three minutes after, not by whole minutes", () => {
		const on = (second: number) =>
			pointsOf(held(second, 3), second, "baron").length > 0;
		expect([FELL - 1, FELL, FELL + 179, FELL + 180].map(on)).toEqual([
			false,
			true,
			true,
			false,
		]);
	});

	it("leaves sieges and objectives as they were", () => {
		for (const contest of ["siege", "objective"] as const) {
			const state = held(at, 3);
			const { causes } = edge(state, contest, {}, undefined, at);
			expect(causes.find(({ key }) => key === "gold")?.points).toBe(
				goldLead(state.blue.paid, state.red.paid, state.context.rules, contest),
			);
			expect(causes.find(({ key }) => key === "baron")?.points).toBe(
				contest === "siege" ? 150_000 : 50_000,
			);
		}
	});
});
