import { ROLES } from "@rift-legends/contracts";
import { expect, test } from "vitest";
import { tournamentOf } from "../career/player-record";
import { pastTitlesOf } from "./past-titles";

// Plan 27, R5 and R6 (#2220, #2133): what the packaged content knows of every
// title before a career.

const titles = pastTitlesOf("real");
const named = (name: string) => titles.find((title) => title.name === name);
const nicks = (name: string) =>
	named(name)?.champion.squad.map(([, nick, role]) => `${role} ${nick}`);

/** Of its games Leaguepedia has no scoreboards; no career shows this league. */
const WITHOUT_GAMES = ["LJL 2014 Grand Finals"];

test("R5: every finalist has a starter in each role", () => {
	const missing = titles.filter(({ champion, runnerUp }) =>
		[champion, runnerUp].some((team) =>
			ROLES.some((role) => !team?.squad.some((one) => one[2] === role)),
		),
	);
	expect(missing.map(({ name }) => name)).toEqual(WITHOUT_GAMES);
	expect(titles.length).toBeGreaterThan(200);
});

test("R5: whoever changed role has in each title the one of then", () => {
	expect(nicks("EU LCS 2017 Summer")).toContain("mid Perkz");
	expect(nicks("MSI 2019")).toContain("bot Perkz");
});

test("R5: there is a Worlds every year since 2011, each with its two finalists", () => {
	const worlds = titles.filter(({ event }) => event === "worlds");
	expect(worlds.map(({ year }) => year)).toEqual(
		Array.from(worlds, (_, at) => 2011 + at),
	);
	expect(worlds.every(({ runnerUp }) => runnerUp)).toBe(true);
	expect(named("Worlds 2012")).toMatchObject({
		champion: { name: "Taipei Assassins" },
		runnerUp: { name: "Azubu Frost" },
	});
	expect(nicks("Worlds 2012")).toEqual([
		"top Stanley",
		"jungle Lilballz",
		"mid Toyz",
		"bot bebe",
		"support MiSTakE",
	]);
});

test("R5: no league has a year without a title between two that have it", () => {
	const years = Map.groupBy(titles, tournamentOf);
	// The LCS and the CBLOL shared the LTA of 2025.
	const shared = ["LTA"];
	for (const [league, own] of years) {
		if (shared.includes(league)) continue;
		const known = new Set(own.map(({ year }) => year));
		const first = Math.min(...known);
		const missing = Array.from(
			{ length: Math.max(...known) - first },
			(_, at) => first + at,
		).filter((year) => !known.has(year));
		expect({ league, missing }).toEqual({
			league,
			// Cancelled.
			missing: league === "msi" ? [2020] : [],
		});
	}
});

test("R6: the finalists lead the places, each club has one and nobody jumps one", () => {
	for (const { name, champion, runnerUp, places } of titles) {
		expect(places.slice(0, 2).map(([club]) => club)).toEqual([
			champion.name,
			runnerUp?.name,
		]);
		expect(new Set(places.map(([club]) => club)).size, name).toBe(
			places.length,
		);
		places.forEach(([, , place], at) => {
			const tied = places[at - 1]?.[2] === place;
			expect(tied || place === at + 1, name).toBe(true);
		});
	}
	expect(named("LCK 2020 Summer")?.places).toHaveLength(10);
});

test("the fictional clubs have no past", () => {
	expect(pastTitlesOf("fictional")).toEqual([]);
});
