import { type MatchEvent, ROLES } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { packagedMatchContent } from "../content";
import { idiv } from "../math/int";
import type { Slot } from "./economy";
import { experienceOfEvent, levelOf, MAX_LEVEL } from "./experience";

const { experience } = packagedMatchContent.rules;
const { levels } = experience;

describe("L1 · level from experience (#338)", () => {
	it("starts at 1 and reaches each level at its exact total", () => {
		expect(levelOf(0, levels)).toBe(1);
		expect(levelOf(279, levels)).toBe(1);
		expect(levelOf(280, levels)).toBe(2);
		expect(levelOf(659, levels)).toBe(2);
		expect(levelOf(660, levels)).toBe(3);
		expect(levelOf(18_359, levels)).toBe(17);
	});

	it("never passes 18, whatever the experience", () => {
		expect(levelOf(18_360, levels)).toBe(MAX_LEVEL);
		expect(levelOf(1_000_000, levels)).toBe(MAX_LEVEL);
	});

	it("uses the game's table: each level costs 100 more than the one before", () => {
		const steps = levels.map((xp, i) => xp - (levels[i - 1] ?? 0));
		expect(steps[0]).toBe(280);
		for (let i = 1; i < steps.length; i++)
			expect(steps[i]).toBe((steps[i - 1] as number) + 100);
	});

	it("never goes down with more experience, and stays within 1 to 18 (L3)", async () => {
		await fc.assert(
			fc.property(
				fc.nat({ max: 40_000 }),
				fc.nat({ max: 5000 }),
				(xp, more) => {
					const level = levelOf(xp, levels);
					expect(level).toBeGreaterThanOrEqual(1);
					expect(level).toBeLessThanOrEqual(MAX_LEVEL);
					expect(levelOf(xp + more, levels)).toBeGreaterThanOrEqual(level);
				},
			),
		);
	});
});

const slots = new Map<string, Slot>(
	(["blue", "red"] as const).flatMap((side) =>
		ROLES.map((role, index) => [`${side}-${role}`, { side, index }] as const),
	),
);

const event = (change: Partial<MatchEvent>): MatchEvent => ({
	game: 1,
	minute: 12,
	second: 30,
	kind: "fight",
	side: "blue",
	zone: "dragon-pit",
	kills: [],
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes: [],
	...change,
});

describe("L2 · experience of an event (#338)", () => {
	const level = (player: string) => (player.startsWith("red") ? 9 : 7);

	it("pays the killer by the victim's level and splits the assist bag, the rest to the first", () => {
		const fight = event({
			kills: [
				{
					killer: "blue-mid",
					victim: "red-bot",
					assists: ["blue-jungle", "blue-support"],
				},
			],
		});
		const earned = experienceOfEvent(fight, slots, experience, level);
		const bag = experience.assist * 9;
		const share = idiv(bag, 2);
		expect(earned.blue).toEqual([
			0,
			bag - share,
			experience.kill * 9,
			0,
			share,
		]);
		expect(earned.red).toEqual([0, 0, 0, 0, 0]);
	});

	it("pays a kill on each side to its own killer", () => {
		const trade = event({
			kills: [
				{ killer: "blue-top", victim: "red-top", assists: [] },
				{ killer: "red-top", victim: "blue-top", assists: [] },
			],
		});
		const earned = experienceOfEvent(trade, slots, experience, level);
		expect(earned.blue[0]).toBe(experience.kill * 9);
		expect(earned.red[0]).toBe(experience.kill * 7);
	});

	it("gives each player of the side that takes an objective its experience", () => {
		const baron = event({ kind: "baron", side: "red", zone: "baron-pit" });
		const earned = experienceOfEvent(baron, slots, experience, level);
		expect(earned.red).toEqual(ROLES.map(() => experience.objectives.baron));
		expect(earned.blue).toEqual([0, 0, 0, 0, 0]);
		const grubs = event({
			kind: "grub",
			zone: "baron-pit",
			grubs: { blue: 2, red: 1 },
		});
		const split = experienceOfEvent(grubs, slots, experience, level);
		expect(split.blue).toEqual(ROLES.map(() => experience.objectives.grub * 2));
		expect(split.red).toEqual(ROLES.map(() => experience.objectives.grub));
	});

	it("gives nothing for a lane, a tower or a siege without kills", () => {
		for (const kind of ["lane", "tower", "siege", "inhibitor"] as const) {
			const earned = experienceOfEvent(
				event({ kind, zone: "lane-top" }),
				slots,
				experience,
				level,
			);
			expect(earned).toEqual({ blue: [0, 0, 0, 0, 0], red: [0, 0, 0, 0, 0] });
		}
	});
});
