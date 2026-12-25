import { readFile } from "node:fs/promises";
import * as fc from "fast-check";
import { expect, test } from "vitest";
import { estimatePersonality, type PersonalityInput } from "./personalities.ts";

type Career = PersonalityInput["career"];

const korean = (
	career: Career,
	honours?: PersonalityInput["honours"],
): PersonalityInput => ({
	id: "player",
	nationality: "KR",
	season: 2026,
	career,
	honours,
});
/** One year a club, from 2027 minus their number, in a region without a home signal. */
const clubs = (...names: string[]): Career =>
	names.map((club, index) => ({
		year: 2027 - names.length + index,
		regions: ["LPL"],
		clubs: [club],
	}));
const final = (year: number, team: string) =>
	({ year, team, event: "league" }) as const;
const noSignal = ["balanced", "competitor"];

test("C3: five years in one club make a player loyal, four do not", () => {
	const stay = ["A", "A", "A", "A", "A"];
	expect(estimatePersonality(korean(clubs(...stay, "B")))).toBe("loyal");
	expect(noSignal).toContain(
		estimatePersonality(korean(clubs(...stay.slice(1), "B"))),
	);
});

test("C3: a club that only changes its name is the same club", () => {
	const career = clubs("SK Telecom T1", "SK Telecom T1", "T1", "T1", "T1");
	expect(estimatePersonality(korean(career))).toBe("loyal");
});

test("#1980: a spell in the club's own academy is not a change of club", () => {
	const career = clubs("T1", "T1 Challengers", "T1", "T1", "T1");
	expect(estimatePersonality(korean(career))).toBe("loyal");
});

test("C3: two stays in the same club do not add up", () => {
	const career = clubs("A", "A", "A", "B", "A", "A");
	expect(noSignal).toContain(estimatePersonality(korean(career)));
});

test("#1980: six changes of club make a mercenary, five do not", () => {
	const moves = clubs("A", "B", "C", "D", "E", "F", "G");
	expect(estimatePersonality(korean(moves))).toBe("mercenary");
	expect(noSignal).toContain(estimatePersonality(korean(moves.slice(1))));
});

test("C3: a move in the middle of a year is one change", () => {
	const career: Career = [
		{ year: 2021, regions: ["LPL"], clubs: ["F"] },
		{ year: 2022, regions: ["LPL"], clubs: ["E"] },
		{ year: 2023, regions: ["LPL"], clubs: ["B"] },
		{ year: 2024, regions: ["LPL"], clubs: ["A", "B"] },
		{ year: 2025, regions: ["LPL"], clubs: ["C", "A"] },
		{ year: 2026, regions: ["LPL"], clubs: ["C", "D"] },
	];
	expect(noSignal).toContain(estimatePersonality(korean(career)));
});

test("C3: five years without leaving the home region make a homebody", () => {
	const home = (years: number, abroad: number[] = []): Career =>
		Array.from({ length: years }, (_, index) => ({
			year: 2027 - years + index,
			regions: abroad.includes(index) ? ["LCK", "LPL"] : ["LCK"],
			clubs: [],
		}));
	expect(estimatePersonality(korean(home(5)))).toBe("homebody");
	expect(noSignal).toContain(estimatePersonality(korean(home(4))));
	expect(noSignal).toContain(estimatePersonality(korean(home(5, [2]))));
	expect(noSignal).toContain(
		estimatePersonality({ ...korean(home(5)), nationality: "CN" }),
	);
	expect(noSignal).toContain(
		estimatePersonality({ ...korean(home(5)), nationality: undefined }),
	);
});

test("C3: clubs that reach more finals each time make a player ambitious", () => {
	const career = clubs("A", "B", "C", "D");
	const honours = (titles: PersonalityInput["honours"]) =>
		estimatePersonality(korean(career, titles));
	expect(
		honours({ titles: [final(2025, "C")], lostFinals: [final(2024, "B")] }),
	).toBe("ambitious");
	// The best club was not the last one with a finished season.
	expect(noSignal).toContain(
		honours({ titles: [final(2024, "B")], lostFinals: [] }),
	);
	// The season in play has no results yet: it neither helps nor counts against.
	expect(honours({ titles: [final(2025, "C")], lostFinals: [] })).toBe(
		"ambitious",
	);
});

test("C3: a career that climbs without leaving home is ambitious, not homebody", () => {
	const career = clubs("A", "A", "B", "B", "B").map((row) => ({
		...row,
		regions: ["LCK"],
	}));
	const honours = { titles: [final(2025, "B")], lostFinals: [] };
	expect(estimatePersonality(korean(career))).toBe("homebody");
	expect(estimatePersonality(korean(career, honours))).toBe("ambitious");
});

test("C3: a player with one club and a short career has no signal", () => {
	expect(noSignal).toContain(estimatePersonality(korean(clubs("A"))));
	expect(noSignal).toContain(estimatePersonality(korean([])));
});

test("C3: without a signal the id decides, and both personalities come out", () => {
	const drawn = Array.from({ length: 400 }, (_, index) =>
		estimatePersonality({ ...korean([]), id: `player-${index}` }),
	);
	for (const name of noSignal) {
		const share = drawn.filter((other) => other === name).length / drawn.length;
		expect(share).toBeGreaterThan(0.4);
	}
});

test("C3: the order of the rows and of the clubs of a year never matters", async () => {
	const year = fc.record({
		year: fc.integer({ min: 2019, max: 2026 }),
		regions: fc.uniqueArray(fc.constantFrom("LCK", "LPL")),
		clubs: fc.uniqueArray(fc.constantFrom("A", "B", "C"), { maxLength: 3 }),
	});
	const honours = fc.array(
		fc
			.tuple(fc.integer({ min: 2019, max: 2025 }), fc.constantFrom("A", "B"))
			.map(([when, team]) => final(when, team)),
	);
	await fc.assert(
		fc.property(
			fc.uniqueArray(year, { selector: (row) => row.year }),
			honours,
			(career, titles) => {
				const reversed = career
					.map((row) => ({ ...row, clubs: [...row.clubs].reverse() }))
					.reverse();
				expect(
					estimatePersonality(
						korean(reversed, { titles: [...titles].reverse(), lostFinals: [] }),
					),
				).toBe(estimatePersonality(korean(career, { titles, lostFinals: [] })));
			},
		),
	);
});

test("C3: every real player carries an estimated personality, and all six come out", async () => {
	const players: { personality?: string; estimated?: string[] }[] = JSON.parse(
		await readFile(
			new URL("../../packages/core/content/real/players.json", import.meta.url),
			"utf8",
		),
	);
	for (const player of players) {
		expect(player.personality).toBeDefined();
		expect(player.estimated).toContain("personality");
	}
	expect(new Set(players.map((player) => player.personality)).size).toBe(6);
});
