import { type CareerPlayerCareer, ROLES } from "@rift-legends/contracts";
import { createI18n } from "@rift-legends/i18n";
import { expect, test } from "vitest";
import { playerCareer } from "../../../../test/history-answers";
import { playerLife } from "./player-life";

const names = {
	t: (await createI18n("es-ES")).t,
	teamName: (id: string) => id,
};
const life = playerLife(names, playerCareer);
const yearOf = (year: number) => life.years.find((one) => one.year === year);

test("his years go in a row, also the ones nothing is known of", () => {
	expect(life.years.map(({ year }) => year)).toEqual([
		2023, 2024, 2025, 2026, 2027,
	]);
	expect(yearOf(2024)).toMatchObject({ real: true, club: null, five: [] });
});

test("he plays with his mates in his own role", () => {
	expect(yearOf(2026)?.five.map(({ id }) => id)).toEqual([
		"forge-top",
		"best-jungle",
		"best-mid",
		"best-bot",
		"best-support",
	]);
	expect(yearOf(2027)?.five).toEqual([]);
});

test("a year without a game of his still shows who played", () => {
	const [, , year] = playerCareer.years;
	if (!year) throw new Error("no year");
	const mates = ROLES.map((role) => ({
		id: `mate-${role}`,
		handle: role,
		role,
		games: 30,
		best: 0,
	}));
	const { years } = playerLife(names, {
		...playerCareer,
		years: [{ ...year, games: 0, mates }],
	});
	expect(years[0]?.five.map(({ id }) => id)).toEqual(mates.map(({ id }) => id));
});

test("the awards of a year, the most important first", () => {
	expect(yearOf(2026)?.awards.map(({ award }) => award)).toEqual([
		"leagueMvp",
		"allPro1",
	]);
	expect(yearOf(2026)?.awards[0]?.name).toMatch(/, Summer Split$/);
	expect(yearOf(2023)?.awards[0]?.name).toBe("LCK, Spring Split");
	expect(life.mvps).toBe(1);
	expect(life.allPros).toBe(2);
});

test("the award of a cup goes by the name of the cup", () => {
	const [year] = playerCareer.years;
	const [award] = year?.awards ?? [];
	if (!year || !award) throw new Error("no award");
	const { years } = playerLife(names, {
		...playerCareer,
		years: [{ ...year, awards: [{ ...award, competition: "LCK 2025 Cup" }] }],
	});
	expect(years[0]?.awards[0]?.name).toBe("LCK Cup");
});

const idle = (firstSeason: number | null): CareerPlayerCareer => ({
	...playerCareer,
	firstSeason,
	years: playerCareer.years.filter(({ year }) => year === 2025 || year > 2026),
});

test("a season of the career without games is of the career", () => {
	const realOf = (career: CareerPlayerCareer) =>
		playerLife(names, career).years.map(({ year, real }) => [year, real]);
	expect(realOf(idle(2026))).toEqual([
		[2025, true],
		[2026, false],
		[2027, false],
	]);
	expect(realOf(idle(null))[1]).toEqual([2026, true]);
});

test("his role is told only when it is the one that is missing", () => {
	const [, , year] = playerCareer.years;
	if (!year) throw new Error("no year");
	const { years } = playerLife(names, {
		...playerCareer,
		years: [{ ...year, mates: year.mates.slice(1) }],
	});
	expect(years[0]?.five.at(-1)).toMatchObject({ id: "best-mid", role: null });
	expect(yearOf(2026)?.five[2]).toMatchObject({ id: "best-mid", role: "mid" });
});

test("two clubs in a year share its width", () => {
	expect(life.bands.map(({ club, from, to }) => [club.id, from, to])).toEqual([
		["KT Rolster", 2023, 2024],
		["T1", 2025, 2026.5],
		["forge", 2026.5, 2028],
	]);
});

test("it opens on the last year he played", () => {
	expect(life.last).toBe(2026);
	expect(
		playerLife(names, { ...playerCareer, years: playerCareer.years.slice(3) })
			.last,
	).toBe(2027);
});

test("a club goes by its last name in its band", () => {
	const [year] = playerCareer.years;
	if (!year) throw new Error("no year");
	const old = { team: "SK Telecom T1", club: "T1" };
	const now = { team: "T1", club: "T1" };
	const { bands } = playerLife(names, {
		...playerCareer,
		years: [
			{ ...year, year: 2018, clubs: [old] },
			{ ...year, year: 2019, clubs: [now] },
		],
		spans: [{ ...old, from: 2018, to: 2019 }],
	});
	expect(bands.map(({ club }) => club.name)).toEqual(["T1"]);
});
