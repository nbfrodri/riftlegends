import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { playerReasons, staffReasons } from "./value-reasons";

// Plan 30, U6 (#1677): why someone is worth what they are, in coarse steps.

const player = {
	level: 82,
	league: "LCK",
	base: 1_000_000,
	age: 0,
	titles: 0,
	awards: 0,
};
const reason = (
	reasons: ReturnType<typeof playerReasons>,
	part: ReturnType<typeof playerReasons>[number]["part"],
) => reasons.find((one) => one.part === part);

describe("playerReasons", () => {
	it.each([
		[92, "up", 3],
		[82, "up", 2],
		[75, "up", 1],
		[74, "down", 1],
		[65, "down", 2],
		[46, "down", 2],
		[45, "down", 3],
	] as const)("level %i goes %s by %i", (level, effect, weight) => {
		expect(reason(playerReasons({ ...player, level }), "level")).toEqual({
			part: "level",
			effect,
			weight,
		});
	});

	it.each([
		[400_000, "up", 3],
		[150_000, "up", 2],
		[50_000, "up", 1],
		[-50_000, "down", 1],
		[-150_000, "down", 2],
		[-400_000, "down", 3],
	] as const)("what age adds, %i, goes %s by %i", (age, effect, weight) => {
		expect(reason(playerReasons({ ...player, age }), "age")).toEqual({
			part: "age",
			effect,
			weight,
		});
	});

	it("leaves out an age that hardly counts", () => {
		expect(reason(playerReasons({ ...player, age: 9000 }), "age")).toBe(
			undefined,
		);
	});

	it.each([
		["LCK", "up", 3],
		["LEC", "up", 2],
		["CBLOL", "down", 1],
		["LFL", "down", 3],
	] as const)("%s pays: %s by %i", (league, effect, weight) => {
		expect(reason(playerReasons({ ...player, league }), "league")).toEqual({
			part: "league",
			effect,
			weight,
		});
	});

	it.each([
		[500, 1],
		[1000, 2],
		[2500, 2],
	] as const)(
		"titles or awards that add %i go up by %i (#2020)",
		(share, weight) => {
			for (const part of ["titles", "awards"] as const)
				expect(
					reason(playerReasons({ ...player, [part]: share }), part),
				).toEqual({ part, effect: "up", weight });
		},
	);

	it("says nothing of titles nor awards without them", () => {
		expect(playerReasons(player).map(({ part }) => part)).toEqual([
			"level",
			"league",
		]);
	});

	it("only looks at how much the age adds for the level, not at the dollars", async () => {
		await fc.assert(
			fc.property(
				fc.integer({ min: 1, max: 1000 }),
				fc.integer({ min: -90, max: 200 }),
				(scale, percent) => {
					const at = (base: number) =>
						playerReasons({ ...player, base, age: (base / 100) * percent });
					expect(at(100 * scale)).toEqual(at(100));
				},
			),
		);
	});
});

it("the staff has the post in place of the age", () => {
	const of = (post: Parameters<typeof staffReasons>[0]["post"]) =>
		staffReasons({ level: 82, league: "LCK", post });
	expect(of("headCoach").map(({ part }) => part)).toEqual([
		"level",
		"post",
		"league",
	]);
	expect(reason(of("headCoach"), "post")).toMatchObject({ effect: "up" });
	expect(reason(of("assistantCoach"), "post")).toMatchObject({
		effect: "down",
		weight: 1,
	});
	expect(reason(of("analyst"), "post")).toMatchObject({
		effect: "down",
		weight: 2,
	});
});
