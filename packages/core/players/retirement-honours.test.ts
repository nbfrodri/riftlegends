import type { PlayerPersonality } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it, test } from "vitest";
import { type Fixed, fromInt, SCALE } from "../math/fixed";
import { max, min } from "../math/int";
import {
	chanceOf,
	honour,
	lineOf,
	multiplierOf,
	players,
	SEASON,
	won,
} from "./retirement.fixtures";
import type { CareerHonour } from "./retirement-honours";

/** One honour more, at equal popularity, against the same player. */
function withOneMore(
	personality: PlayerPersonality,
	extra: fc.Arbitrary<CareerHonour>,
	check: (more: number, before: number) => void,
) {
	return fc.assert(
		fc.property(players, extra, fc.boolean(), (input, added, final) => {
			const before = { ...input, personality };
			const more = final
				? { ...before, lostFinals: [...before.lostFinals, added] }
				: { ...before, titles: [...before.titles, added] };
			check(chanceOf(more).chance, chanceOf(before).chance);
		}),
	);
}
const threeWorlds = [1, 2, 3].map(() => won("worlds"));

describe.each(["competitor", "ambitious"] as const)("R9: %s", (personality) => {
	it("more honours never raise it", () =>
		withOneMore(personality, honour, (more, before) =>
			expect(more).toBeLessThanOrEqual(before),
		));

	it("goes from ×1 without titles to the floor with three Worlds", () => {
		expect(lineOf({ personality }, "honours")).toBeUndefined();
		expect(
			lineOf({ personality, titles: [won("league")] }, "honours"),
		).toMatchObject({ multiplier: 9_100, reason: "keepsCompeting" });
		expect(multiplierOf({ personality, titles: threeWorlds }, "honours")).toBe(
			5_000,
		);
	});
});

describe("R10: loyal", () => {
	it("more honours with his club never raise it", () =>
		withOneMore(
			"loyal",
			honour.map((extra) => ({ ...extra, withClub: true })),
			(more, before) => expect(more).toBeLessThanOrEqual(before),
		));

	it("those with other clubs do not change it", () =>
		withOneMore(
			"loyal",
			honour.map((extra) => ({ ...extra, withClub: false })),
			(more, before) => expect(more).toBe(before),
		));

	it("only a Worlds with his club holds him, down to the floor", () => {
		const loyal = { personality: "loyal" } as const;
		expect(
			lineOf({ ...loyal, titles: threeWorlds }, "honours"),
		).toBeUndefined();
		expect(
			lineOf(
				{ ...loyal, titles: [won("worlds", { withClub: true })] },
				"honours",
			),
		).toMatchObject({ multiplier: 7_000, reason: "titlesWithClub" });
		expect(
			multiplierOf(
				{
					...loyal,
					titles: threeWorlds.map((t) => ({ ...t, withClub: true })),
				},
				"honours",
			),
		).toBe(5_000);
	});
});

describe.each(["balanced", "homebody"] as const)("R11: %s", (personality) => {
	const big = ["worlds", "msi", "firstStand"] as const;

	it("more honours never raise it, but for a big title of this season", () =>
		withOneMore(
			personality,
			honour.map((extra) => ({ ...extra, year: SEASON - 1 })),
			(more, before) => expect(more).toBeLessThanOrEqual(before),
		));

	test.each(big)("wants to leave at the top the season he wins %s", (event) => {
		const at = (year: number) =>
			lineOf({ personality, titles: [won(event, { year })] }, "honours");
		const held = event === "worlds" ? 9_000 : 9_500;
		expect(at(SEASON)).toMatchObject({
			multiplier: held * 1.25,
			reason: "atTheTop",
		});
		expect(at(SEASON - 1)).toMatchObject({
			multiplier: held,
			reason: "slightlyHeld",
		});
	});

	it("neither a league nor a lost final is the top", () => {
		const league = won("league", { year: SEASON });
		const final = won("worlds", { year: SEASON });
		expect(multiplierOf({ personality, titles: [league] }, "honours")).toBe(
			9_700,
		);
		expect(multiplierOf({ personality, lostFinals: [final] }, "honours")).toBe(
			9_500,
		);
	});

	it("has its own floor", () => {
		expect(multiplierOf({ personality, titles: threeWorlds }, "honours")).toBe(
			8_000,
		);
	});
});

describe("R12: mercenary", () => {
	const personality = "mercenary";

	it("honours do not change it", () =>
		withOneMore(personality, honour, (more, before) =>
			expect(more).toBe(before),
		));

	it("more popularity never raises it", async () => {
		const points = fc.integer({ min: 0, max: 100 * SCALE });
		await fc.assert(
			fc.property(players, points, points, (input, a, b) => {
				const at = (popularity: number) =>
					chanceOf({ ...input, personality, popularity: popularity as Fixed })
						.chance;
				expect(at(max(a, b))).toBeLessThanOrEqual(at(min(a, b)));
			}),
		);
	});

	it("three Worlds and little popularity: only the popularity counts", () => {
		expect(
			lineOf(
				{ personality, titles: threeWorlds, popularity: fromInt(5) },
				"honours",
			),
		).toMatchObject({ multiplier: 9_500, reason: "popularity" });
		expect(
			multiplierOf({ personality, popularity: fromInt(80) }, "honours"),
		).toBe(6_000);
	});
});

it("R13: honours count whenever he is looked at, streaming or not", () => {
	const titles = [won("worlds")];
	for (const untilSeason of [SEASON, null]) {
		for (const points of [0, 40]) {
			expect(
				multiplierOf(
					{
						age: 28,
						personality: "competitor",
						untilSeason,
						titles,
						popularity: fromInt(points),
					},
					"honours",
				),
			).toBe(7_000);
		}
	}
});
