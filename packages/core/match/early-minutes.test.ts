import { describe, expect, it } from "vitest";
import early from "../content/real/pro-early.json";
import { SCALE } from "../math";
import { phaseShape } from "./contests/fight-rate";
import { earlyShape } from "./early-minutes";
import { matchSetup } from "./fixtures/setup";
import { gankLane, VARIABLE } from "./schedule";
import { createMatch } from "./state";

// Plan 45, #1301: the ganks, skirmishes and lane kills come in the minutes the
// pros' do (`pro-early.json`), from 2:00 to 14:00, and as many as before.

/** The minutes of the game from 2:00 to 14:00: the first one is the 1. */
const MINUTES = Array.from({ length: 12 }, (_, i) => i + 3);
const PLAYS = ["ganks", "skirmishes", "laneKills"] as const;
const total = (counts: readonly number[]) => counts.reduce((a, b) => a + b, 0);

describe("the pros' early plays by minute (#1301)", () => {
	it.each(PLAYS)(
		"the shape of the %s is the pros' and adds up to its twelve minutes",
		(play) => {
			const counts = early[play];
			const shapes = MINUTES.map((minute) => earlyShape(play, minute));
			shapes.forEach((shape, i) => {
				const pro = ((counts[i] ?? 0) * 12 * SCALE) / total(counts);
				expect((shape - pro) ** 2).toBeLessThanOrEqual(1);
			});
			expect((total(shapes) - 12 * SCALE) ** 2).toBeLessThanOrEqual(12 ** 2);
		},
	);

	it.each(PLAYS)("there is no shape of the %s out of those minutes", (play) => {
		for (const minute of [1, 2, 15, 30])
			expect(earlyShape(play, minute)).toBe(0);
	});

	it("the ganks come in the minutes the pros' do", () => {
		const state = createMatch(matchSetup());
		const seeds = 6_000;
		const drawn = MINUTES.map((minute) => {
			let ganks = 0;
			for (let seed = 0; seed < seeds; seed++)
				if (gankLane({ ...state, minute, context: { ...state.context, seed } }))
					ganks++;
			return ganks;
		});
		drawn.forEach((ganks, i) => {
			const pro = (early.ganks[i] ?? 0) / total(early.ganks);
			const share = ganks / total(drawn);
			const variance = (pro * (1 - pro)) / total(drawn);
			expect((share - pro) ** 2, `minute ${i + 3}`).toBeLessThan(16 * variance);
		});
	});

	it("the skirmishes come in the minutes the pros' do", () => {
		const shapes = MINUTES.map((minute) => phaseShape((minute - 1) * 60 + 30));
		shapes.forEach((shape, i) => {
			const pro = (early.skirmishes[i] ?? 0) / total(early.skirmishes);
			expect((shape / total(shapes) - pro) ** 2).toBeLessThan(0.001 ** 2);
		});
	});

	it("a won lane kills in the minutes the pros' do, and before 2:00 never", () => {
		const state = createMatch(matchSetup());
		const chances = MINUTES.map((minute) =>
			VARIABLE.soloKill({ ...state, minute }),
		);
		chances.forEach((chance, i) => {
			const pro = (early.laneKills[i] ?? 0) / total(early.laneKills);
			expect((chance / total(chances) - pro) ** 2).toBeLessThan(0.001 ** 2);
		});
		expect(VARIABLE.soloKill({ ...state, minute: 2 })).toBe(0);
	});
});
