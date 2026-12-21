import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { rateSeason } from "./legend-prime.ts";
import {
	leagueId,
	legendDecision,
	legendPool,
	parseLegends,
	primeOf,
} from "./legends.ts";

const candidate = {
	id: "Test",
	birthDate: "1989-01-02",
	lastYear: 2024,
	events: 4,
	years: [20, 20, 19],
	finals: [
		{
			League: "World Championship",
			Place: "1",
			Page: "2016 Season World Championship",
		},
		{ League: "Mid-Season Invitational", Place: "1" },
		{ League: "First Stand", Place: "2" },
		{
			League: "Europe League Championship Series",
			Place: "2",
			Page: "Summer Playoffs",
		},
		{ League: "LoL Champions Korea", Place: "2", Page: "Spring Season" },
	],
};
test("L1: 21 plus four played internationals admits both ties, no rounding", () => {
	for (const id of ["A", "B"])
		expect(legendDecision({ ...candidate, id }, 2026)).toMatchObject({
			points: 25,
			status: "rule",
		});
	expect(legendDecision({ ...candidate, events: 3 }, 2026).status).toBe(
		"points",
	);
});
test("L2: current team duties, recent games, birth date, age, rosters and staff", () => {
	for (const role of ["Coach", "Manager", "Owner"])
		expect(legendDecision({ ...candidate, team: "T", role }, 2026).status).toBe(
			"team",
		);
	for (const role of ["Caster", "Streamer"])
		expect(legendDecision({ ...candidate, team: "T", role }, 2026).status).toBe(
			"rule",
		);
	for (const lastYear of [2025, 2026])
		expect(legendDecision({ ...candidate, lastYear }, 2026).status).toBe(
			"recent",
		);
	expect(legendDecision({ ...candidate, birthDate: "" }, 2026).status).toBe(
		"birthDate",
	);
	for (const birthDate of ["1989-01-01"])
		expect(legendDecision({ ...candidate, birthDate }, 2026).status).toBe(
			"age",
		);
	for (const occupied of ["staff", "roster"] as const)
		expect(legendDecision({ ...candidate, occupied }, 2026).status).toBe(
			occupied,
		);
});
test("L2a: exceptions can veto, but cannot override eligibility", () => {
	const imp = { ...candidate, id: "Imp", events: 0 };
	expect(legendDecision(imp, 2026).status).toBe("exception");
	expect(legendDecision({ ...imp, lastYear: 2025 }, 2026)).toMatchObject({
		status: "recent",
		warning: expect.stringContaining("Imp"),
	});
	expect(
		legendDecision(candidate, 2026, { action: "exclude", reason: "Duplicate" })
			.status,
	).toBe("excluded");
});
test("L3: most recent tied prime, never a short season", () => {
	const year = { year: 2017, games: 30, level: 80 };
	expect(primeOf([year])).toEqual(year);
	expect(
		primeOf([
			{ ...year, year: 2018 },
			year,
			{ ...year, games: 29, level: 91 },
			{ ...year, year: 2019, level: 79 },
		])?.year,
	).toBe(2018);
});
test("L4: historical leagues use the corresponding modern points", () => {
	expect(
		[
			"Europe League Championship Series",
			"North America League Championship Series",
			"LoL Master Series",
			"Pacific Championship Series",
		].map(leagueId),
	).toEqual(["LEC", "LCS", "LCP", "LCP"]);
});
test("L5: combine prime and last year only once, ignore removed champions and decay to 40", () => {
	const picks = new Map([
		[2018, ["X", "X", "X", "Y", "Removed"]],
		[2019, ["Y", "Y", "Y"]],
		[2020, ["X"]],
	]);
	const known = new Set(["X", "Y"]);
	expect(legendPool(picks, 2018, 2020, 2022, known)).toMatchObject({
		estimated: true,
		mastery: [
			{ champion: "X", value: 50 },
			{ champion: "Y", value: 40 },
		],
	});
	expect(legendPool(picks, 2018, 2018, 2019, known).mastery[0]?.value).toBe(52);
});
test("L6: reject missing provenance", () => {
	expect(() => parseLegends('{"players":[]}')).toThrow(/provenance/i);
});
test("L6–L7: published legends and all 24 control decisions", async () => {
	const url = new URL(
		"../../packages/core/content/real/legends.json",
		import.meta.url,
	);
	const file = parseLegends(await readFile(url, "utf8").catch(() => "{}"));
	expect(file.players.map((p) => p.handle).sort()).toEqual(
		"Bang Wolf Ambition GorillA PraY CuVee Bengi Khan Smeb Mystic Haru Blank Watch MaRin Fly Jensen Bjergsen WildTurtle Smoothie Xmithie Meteos Svenskeren Balls Hai Hauntzer LemonNation Stixxay Uzi Ming Zz1tai Condi Mlxg NaMei 957 Yagao SwordArt Unified Hanabi Ziv Westdoor Mountain Albis YellOwStaR Broxah Kobbe Imp Ning Froggen"
			.split(" ")
			.sort(),
	);
	expect(
		file.players.every(
			(p) => p.primeYear <= p.lastYear && p.games >= 30 && p.mastery.length > 0,
		),
	).toBe(true);
	const checklist: Record<string, string> = {};
	for (const [status, names] of Object.entries({
		rule: "Uzi Bang Bjergsen Smeb MaRin Mlxg",
		exception: "Imp Ning Froggen",
		recent: "Faker TheShy Rookie Doinb Rekkles Jankos Doublelift Maple Levi",
		staff: "Mata Clearlove Perkz",
		team: "Deft xPeke brTT",
	})) {
		for (const name of names.split(" ")) checklist[name] = status;
	}
	expect(file.checklist).toEqual(checklist);
});
test("L4: J1 farming uses only same-year, same-league and same-role peers, vision is estimated when absent", () => {
	const a = {
		Link: "A",
		Role: "Mid",
		League: "LoL The Champions",
		Year: "2014",
		Games: "30",
		CS: "6000",
		Minutes: "900",
		Won: "Yes",
	};
	const b = { ...a, Link: "B", CS: "3000" };
	const peers = [
		a,
		b,
		{ ...b, Link: "C", CS: "7000", Year: "2015" },
		{ ...b, Link: "D", CS: "7000", League: "LoL Master Series" },
		{ ...b, Link: "E", CS: "7000", Role: "Top" },
	];
	const score = rateSeason(peers, peers, "A", 2014, 0);
	expect(score?.attributes.farming).toBe(86);
	expect(score?.estimated).toContain("vision");
	expect(score?.league).toBe("LCK");
});

test("L5: a missing final year cannot silently leave the prime as the whole pool", () => {
	expect(() =>
		legendPool(
			new Map([[2017, ["Gragas"]]]),
			2017,
			2019,
			2026,
			new Set(["Gragas"]),
		),
	).toThrow(/2019/);
});
