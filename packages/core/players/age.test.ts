import { expect, test } from "vitest";
import { agePeak, developmentAge, roleMedianAges } from "./age";

test("E7: the personal peak depends only on the career seed and the player", () => {
	expect(agePeak(2026, "Faker")).toBe(agePeak(2026, "Faker"));
	expect(agePeak(2026, "Faker")).toBeGreaterThanOrEqual(-2);
	expect(agePeak(2026, "Faker")).toBeLessThanOrEqual(2);
});

test("E7: another career seed gives the same player other peaks", () => {
	const peaks = new Set(
		Array.from({ length: 20 }, (_, seed) => agePeak(seed, "Faker")),
	);
	expect(peaks.size).toBeGreaterThan(1);
});

test("E7: peaks from -2 to +2 follow the weights 1, 2, 4, 2, 1", () => {
	const counts = [0, 0, 0, 0, 0];
	for (let index = 0; index < 10_000; index++) {
		const peak = agePeak(7, `player-${index}`);
		counts[peak + 2] = (counts[peak + 2] ?? 0) + 1;
	}
	const expected = [1000, 2000, 4000, 2000, 1000];
	for (const [slot, count] of counts.entries()) {
		expect(count).toBeGreaterThan((expected[slot] ?? 0) - 200);
		expect(count).toBeLessThan((expected[slot] ?? 0) + 200);
	}
});

const roster = [
	{ role: "mid", birthDate: "2004-03-01" },
	{ role: "mid", birthDate: "2003-06-10" },
	{ role: "mid", birthDate: "2001-01-20" },
	{ role: "mid", birthDate: "2000-12-31" },
	{ role: "support", birthDate: "2002" },
	{ role: "support" },
] as const;

test("E8: the median age of each role uses the players with a known birth date", () => {
	expect(roleMedianAges(roster, "2026-01-15")).toMatchObject({
		mid: 23,
		support: 24,
	});
});

test("E8: a role without birth dates falls back to 23", () => {
	expect(roleMedianAges(roster, "2026-01-15")).toMatchObject({
		top: 23,
		jungle: 23,
		bot: 23,
	});
});

test("E8: a player without a birth date takes his role median, marked estimated", () => {
	const medians = roleMedianAges(roster, "2026-01-15");
	expect(developmentAge({ role: "support" }, "2026-01-15", medians)).toEqual({
		age: 24,
		estimated: true,
	});
	expect(
		developmentAge(
			{ role: "mid", birthDate: "2001-01-20" },
			"2026-01-15",
			medians,
		),
	).toEqual({ age: 24, estimated: false });
});

test("E8: only the birth year counts the whole year as lived", () => {
	const medians = roleMedianAges(roster, "2026-01-15");
	expect(
		developmentAge(
			{ role: "support", birthDate: "2002" },
			"2026-01-15",
			medians,
		),
	).toEqual({ age: 24, estimated: false });
});
