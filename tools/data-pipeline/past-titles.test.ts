import { expect, test } from "vitest";
import type { CargoRow } from "./client.ts";
import type { HonourYear } from "./honour-queries.ts";
import { buildPastTitles } from "./past-titles.ts";

// Plan 27, R5 and R6 (#2220, #2133): every title since 2011, with who played it
// and where each club finished.

const season = "LCK/2024 Season/Spring Season";
const playoffs = "LCK/2024 Season/Spring Playoffs";
const phase = (Phase: string, Ends: string, Playoffs = "0"): CargoRow => ({
	...{ Phase, League: "LoL Champions Korea", Year: "2024", Split: "Spring" },
	...{ Ends, Playoffs, Qualifier: "0" },
});
const place = (Phase: string, Place: number, Team: string, Outcome = "") => ({
	...{ Phase, Place: String(Place), Team, Outcome },
});
const games = (
	Link: string,
	Role: string,
	Games: number,
	fields: CargoRow = {},
): CargoRow => ({
	...{ Phase: playoffs, Team: "A", Link, Page: Link, Name: Link },
	...{ Role, Games: String(Games), ...fields },
});
const final = [place(playoffs, 1, "A", "Win"), place(playoffs, 2, "B", "Loss")];
const five = [
	games("S", "Support", 9),
	games("T", "Top", 9),
	games("J", "Jungle", 9),
	games("M", "Mid", 9),
	games("B", "Bot", 9),
];
const build = (fields: Partial<HonourYear>, ids: string[] = []) =>
	buildPastTitles(
		[
			{
				phases: [
					phase(season, "2024-03-20"),
					phase(playoffs, "2024-04-14", "1"),
				],
				places: final,
				played: five,
				awards: [],
				...fields,
			},
		],
		ids,
	);
const champions = (played: CargoRow[], ids?: string[]) =>
	build({ played }, ids)[0]?.champion.squad;

test("R5: a title has its whole line-up by role, whoever is in the content", () => {
	expect(
		build({ played: [...five, games("X", "Top", 3, { Team: "B" })] }),
	).toEqual([
		{
			...{ year: 2024, event: "league", name: "LCK 2024 Spring" },
			champion: {
				...{ name: "A", id: "A" },
				squad: [
					["T", "T", "top", 9],
					["J", "J", "jungle", 9],
					["M", "M", "mid", 9],
					["B", "B", "bot", 9],
					["S", "S", "support", 9],
				],
			},
			runnerUp: { name: "B", id: "B", squad: [["X", "X", "top", 3]] },
			places: [
				["A", "A", 1],
				["B", "B", 2],
			],
		},
	]);
});

test("R5: whoever played the playoffs goes before who played more until then", () => {
	const played = [
		...five,
		games("Old", "Mid", 30, { Phase: season }),
		games("M", "Mid", 2, { Phase: season }),
	];
	expect(champions(played)?.filter(([, , role]) => role === "mid")).toEqual([
		["M", "M", "mid", 11],
		["Old", "Old", "mid", 30],
	]);
});

test("R5: someone of two roles has the one of the playoffs, and is there once", () => {
	const played = [...five, games("T", "Mid", 20, { Phase: season })];
	expect(champions(played)?.filter(([id]) => id === "T")).toEqual([
		["T", "T", "top", 29],
	]);
});

test("R5: two who shared their roles get one each before someone who hardly played", () => {
	const shared = [
		...five.filter(({ Role }) => Role !== "Top" && Role !== "Mid"),
		...[games("P", "Mid", 6), games("P", "Top", 5)],
		...[games("Q", "Mid", 5), games("Q", "Top", 3)],
		games("Z", "Top", 3),
	];
	expect(
		champions(shared)?.map(([id, , role, played]) => `${role} ${id} ${played}`),
	).toEqual([
		"top P 11",
		"top Z 3",
		"jungle J 9",
		"mid Q 8",
		"bot B 9",
		"support S 9",
	]);
});

test("R5: has the name of then and the id of the content, whatever link it is under", () => {
	const old = games("Knight9", "Mid", 9, { Page: "Knight~1" });
	const rows = [...five.filter(({ Role }) => Role !== "Mid"), old];
	const mid = (ids?: string[]) =>
		champions(rows, ids)?.find(([, , role]) => role === "mid");
	expect(mid()).toEqual(["Knight~1", "Knight9", "mid", 9]);
	expect(mid(["Knight9"])).toEqual(["Knight9", "Knight9", "mid", 9]);
	expect(mid(["knight~1"])).toEqual(["knight~1", "Knight9", "mid", 9]);
});

test("R5: tells the best of the final, whoever it was", () => {
	const award = {
		...{ Phase: playoffs, Display: "Finals MVP", Link: "M", Page: "M" },
		...{ League: "LoL Champions Korea", Playoffs: "1" },
	};
	expect(build({ awards: [award] })[0]?.mvp).toBe("M");
	expect(
		build({ awards: [{ ...award, Display: "All Pro Team" }] })[0],
	).not.toHaveProperty("mvp");
});

test("R6: who did not reach the playoffs goes after them, as the season left them", () => {
	const table = ["B", "A", "C", "D", "E"].map((team, at) =>
		place(season, at + 1, team),
	);
	const tied = [
		...table.slice(0, 3),
		place(season, 4, "D"),
		place(season, 4, "E"),
	];
	const placesOf = (places: CargoRow[]) =>
		build({ places })[0]?.places.map(([name, , at]) => `${at} ${name}`);
	const third = [...final, place(playoffs, 3, "C")];
	expect(placesOf([...table, ...third])).toEqual([
		"1 A",
		"2 B",
		"3 C",
		"4 D",
		"5 E",
	]);
	expect(placesOf([...tied, ...final])).toEqual([
		"1 A",
		"2 B",
		"3 C",
		"4 D",
		"4 E",
	]);
});

test("R6: a club that changed its name before the playoffs has one place", () => {
	const places = [
		place(season, 1, "yoe Flash Wolves"),
		...[place(season, 2, "A"), place(season, 3, "Suning")],
		...[
			place(playoffs, 1, "A", "Win"),
			place(playoffs, 2, "Flash Wolves", "Loss"),
		],
	];
	expect(build({ places })[0]?.places).toEqual([
		["A", "A", 1],
		["Flash Wolves", "Flash Wolves", 2],
		["Suning", "Weibo Gaming", 3],
	]);
});

test("R6: a competition without a champion on record is not a title", () => {
	expect(build({ places: [place(playoffs, 1, "A")] })).toEqual([]);
});
