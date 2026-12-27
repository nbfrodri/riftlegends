import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { CargoRow } from "./client.ts";
import { exProLeague, exProLeagueNames } from "./ex-pro-leagues.ts";
import { completeFields } from "./ex-pro-ratings.ts";
import {
	type Career,
	exProSource,
	openScale,
	peers,
	statsRow,
} from "./ex-pros.fixtures.ts";
import { buildExPros, type ExProScale, pageResolver } from "./ex-pros.ts";

const season = 2026;

function build(
	careers: readonly Career[],
	{
		occupied = [],
		scale = openScale,
	}: { occupied?: string[]; scale?: ExProScale } = {},
) {
	return buildExPros(exProSource([...careers, ...peers(2021)]), {
		season,
		occupied,
		scale,
		championOf: (name) => name || undefined,
	});
}

const ace = (overrides: Partial<Career> = {}): Career => ({
	link: "Ace",
	stats: [statsRow("Ace", 2021)],
	...overrides,
});
const ids = (players: { id: string }[]) => players.map(({ id }) => id);

describe("R1: who enters", () => {
	test("somebody without a team, with games enough, a birth date and a year since 2016", () => {
		expect(ids(build([ace()]))).toEqual(["Ace"]);
	});

	test.each([
		["20 games are enough", 20, ["Ace"]],
		["19 are not", 19, []],
	])("%s", (_, games, expected) => {
		const stats = [statsRow("Ace", 2021, { Games: String(games) })];
		expect(ids(build([ace({ stats })]))).toEqual(expected);
	});

	test.each([
		["last played in 2016", 2016, ["Ace"]],
		["last played in 2015", 2015, []],
		["last played this season", 2026, ["Ace"]],
	])("%s", (_, year, expected) => {
		expect(ids(build([ace({ stats: [statsRow("Ace", year)] })]))).toEqual(
			expected,
		);
	});

	test.each(["", "2030-01-01", "not a date"])(
		"without a possible birth date (%j) there is no age curve: out",
		(Birthdate) => {
			expect(build([ace({ person: { Birthdate } })])).toEqual([]);
		},
	);

	test("retired or not on Leaguepedia, they enter, and the file does not say it", () => {
		const [retired] = build([ace({ person: { IsRetired: "1" } })]);
		const [active] = build([ace({ person: { IsRetired: "0" } })]);
		expect(retired).toEqual(active);
		expect(JSON.stringify(retired)).not.toMatch(/retired/i);
	});

	test("the level of today reaches the median second division of the region, or they stay out", () => {
		const [player] = build([ace()]);
		const levelToday = player?.levelToday ?? 0;
		const withMedian = (median: number) =>
			build([ace()], {
				scale: { ...openScale, medians: new Map([["LCK", median]]) },
			});
		expect(ids(withMedian(levelToday))).toEqual(["Ace"]);
		expect(withMedian(levelToday + 0.5)).toEqual([]);
	});

	test("games in events of several leagues rate nobody", () => {
		const stats = [statsRow("Ace", 2021, { League: "European Masters" })];
		expect(build([ace({ stats })])).toEqual([]);
	});
});

describe("R2: rosters, staff and legends win", () => {
	test("whoever is already in the content stays out, whatever the case of the link", () => {
		for (const id of ["Ace", "ace"])
			expect(build([ace()], { occupied: [id] })).toEqual([]);
		expect(ids(build([ace()], { occupied: ["Acer"] }))).toEqual(["Ace"]);
	});

	test("a content player filed under an old link is the same person (#1911)", () => {
		const renamed = ace({ stats: [statsRow("Ace9", 2021)], page: "Ace" });
		expect(build([renamed], { occupied: ["Ace9"] })).toEqual([]);
	});

	test("two links of one person give one player with all the games", () => {
		const [player, ...others] = build([
			ace({
				page: "Ace",
				stats: [
					statsRow("ACE", 2021, { Games: "12" }),
					statsRow("Ace9", 2021, { Games: "15", Won: "No" }),
				],
			}),
		]);
		expect(others).toEqual([]);
		expect(player).toMatchObject({ id: "Ace", games: 27 });
	});

	test("two people with the same nick stay apart", () => {
		const twin = (id: string): Career => ({
			link: id,
			stats: [statsRow(id, 2021)],
		});
		expect(
			ids(build([twin("Ace~1111111111111111"), twin("Ace~2222222222222222")])),
		).toHaveLength(2);
	});
});

describe("R3: what each one carries", () => {
	test("the attributes come from the last year with 20 games, the rest from the last one", () => {
		const [player] = build([
			ace({
				stats: [
					statsRow("Ace", 2021),
					statsRow("Ace", 2023, {
						League: "Turkish Championship League",
						Team: "New Club",
						Games: "6",
					}),
				],
			}),
		]);
		expect(player).toMatchObject({
			region: "LEC",
			lastLeague: "TCL",
			lastTeam: "New Club",
			lastYear: 2023,
			year: 2021,
			league: "LCK Challengers League",
			role: "mid",
			nationality: "KR",
			birthDate: "1999-03-04",
			games: 40,
		});
	});

	test("the last team is that of the last game, not that of most games", () => {
		const [player] = build([
			ace({
				stats: [
					statsRow("Ace", 2021, { LastGame: "2021-03-01 10:00:00" }),
					statsRow("Ace", 2021, {
						Team: "New Club",
						Games: "5",
						LastGame: "2021-08-02 10:00:00",
					}),
				],
			}),
		]);
		expect(player?.lastTeam).toBe("New Club");
	});

	test("the last year is that of the last game, not that of its tournament", () => {
		const stats = [
			statsRow("Ace", 2021),
			statsRow("Ace", 2024, {
				Games: "5",
				LastGame: "2023-10-08 10:49:00",
			}),
		];
		expect(build([ace({ stats })])[0]?.lastYear).toBe(2023);
	});

	test("the 20 games are of the league that rates them", () => {
		const elsewhere = (year: number, League: string, Games: string) =>
			statsRow("Ace", year, { League, Games });
		const [player] = build([
			ace({
				stats: [
					statsRow("Ace", 2021),
					elsewhere(2023, "LCK Challengers League", "12"),
					elsewhere(2023, "LoL Champions Korea", "12"),
				],
			}),
		]);
		expect(player).toMatchObject({ year: 2021, games: 40, lastYear: 2023 });
	});

	test("the role is the one of the last two years played, if a year with games enough rates it", () => {
		const swap = (games: string) =>
			build([
				ace({
					stats: [
						statsRow("Ace", 2021, { Games: games }),
						statsRow("Ace", 2023, { Role: "Top", Games: "22" }),
					],
				}),
			])[0];
		expect(swap("36")).toMatchObject({ role: "mid", year: 2021 });
		expect(swap("18")).toMatchObject({ role: "top", year: 2023 });
	});

	test("nobody grows while out: only the year after the rated one counts as played", () => {
		const young = (stats: CargoRow[]) =>
			build([ace({ person: { Birthdate: "2003-03-04" }, stats })])[0];
		const out = young([statsRow("Ace", 2021)]);
		const fewGames = young([
			statsRow("Ace", 2021),
			statsRow("Ace", 2025, { Games: "3" }),
		]);
		expect(fewGames?.levelToday).toBe(out?.levelToday);
	});

	test("a last team known only from the games counts too", () => {
		const official = statsRow("Ace", 2021);
		const unofficial = statsRow("Ace", 2023, {
			League: "Prime League Pro Division",
			Team: "New Club",
		});
		const [player] = build([
			ace({
				stats: [official, unofficial],
				clubs: [
					{
						Link: "Ace",
						Page: "Ace",
						Team: "Old Club",
						Leagues: "LCK Challengers League",
						Games: "40",
						Year: "2021",
					},
				],
			}),
		]);
		expect(player).toMatchObject({ lastTeam: "New Club", lastYear: 2023 });
	});

	test("a side put together for an event is nobody's last team", () => {
		const stats = [statsRow("Ace", 2021)];
		const club = {
			Link: "Ace",
			Page: "Ace",
			Team: "Old Club",
			Leagues: "LCK Challengers League",
			Games: "40",
			Year: "2021",
		};
		const [player] = build([
			ace({
				stats,
				clubs: [
					club,
					{
						...club,
						Team: "All Stars",
						Leagues: "LPL All-Star 2022",
						Year: "2023",
					},
				],
			}),
		]);
		expect(player).toMatchObject({ lastTeam: "Old Club", lastYear: 2023 });
	});

	test("a year without damage or vision gives those attributes, estimated and marked", () => {
		const bare: CargoRow = {
			Damage: "",
			DamageGames: "0",
			Vision: "",
			VisionGames: "0",
		};
		const [whole] = build([ace()]);
		const [player] = build([ace({ stats: [statsRow("Ace", 2021, bare)] })]);
		expect(whole?.estimated).not.toContain("vision");
		expect(player?.estimated).toContain("vision");
		expect(player?.attributes.vision).toBeGreaterThan(0);
	});

	test("the pool loses mastery for each year out", () => {
		const mastery = (year: number) =>
			build([ace({ stats: [statsRow("Ace", year)] })])[0]?.mastery[0]?.value;
		expect(mastery(2026)).toBeGreaterThan(mastery(2024) ?? 0);
	});

	test("a version of this season keeps its level", () => {
		const [player] = build([ace({ stats: [statsRow("Ace", 2026)] })]);
		expect(player?.levelToday).toBe(player?.level);
	});
});

describe("R3: old leagues", () => {
	test.each([
		["Europe League Championship Series", 2017, "LEC", "LEC"],
		["LoL Master Series", 2018, "LCP", "LCP"],
		["Pacific Championship Series", 2023, "LCP", "LCP"],
		["Pacific Championship Series", 2025, "LCP", "PCS"],
		["Turkish Championship League", 2018, "LEC", "TCL"],
		["Garena Premier League", 2016, "LCP", undefined],
		["Oceanic Pro League", 2018, "LCP", undefined],
		["LoL Continental League", 2019, "LEC", undefined],
		["Liga Latinoamerica", 2021, "LCS", undefined],
		["LoL Development League", 2024, "LPL", undefined],
		["Challengers Korea", 2018, "LCK", undefined],
	])("%s in %i belongs to %s today", (name, year, region, league) => {
		expect(exProLeague(name, year)).toEqual({
			region,
			...(league ? { league } : {}),
		});
	});

	test("events and unknown leagues place nobody", () => {
		for (const name of ["World Championship", "EMEA Masters", "Unknown Cup"])
			expect(exProLeague(name, 2023)).toBeUndefined();
	});

	test("each league is asked for once", () => {
		expect(new Set(exProLeagueNames).size).toBe(exProLeagueNames.length);
	});
});

describe("partial fields", () => {
	const rows = (vision: string, games: string) => [
		statsRow("Ace", 2020, { Games: "10", Vision: vision, VisionGames: games }),
		statsRow("Ace", 2020, { Games: "10", Vision: "", VisionGames: "0" }),
	];
	test("half of the games are enough to know the rate of the rest", () => {
		expect(completeFields(rows("300", "10")).map((r) => r.Vision)).toEqual([
			"300",
			"300",
		]);
	});
	test("with fewer, the field is not known", () => {
		expect(completeFields(rows("270", "9")).map((r) => r.Vision)).toEqual([
			"",
			"",
		]);
	});
	test("a field saved as zero in every game is not known either", () => {
		expect(completeFields(rows("0", "10")).map((r) => r.Vision)).toEqual([
			"",
			"",
		]);
	});
});

test("property: every link of a person leads to the same page, in any case", async () => {
	const word = fc.stringMatching(/^[A-Za-z][A-Za-z0-9 ]{0,8}$/);
	await fc.assert(
		fc.property(word, fc.uniqueArray(word), (Page, links) => {
			const pageOf = pageResolver(links.map((Link) => ({ Link, Page })));
			for (const link of links) {
				expect(pageOf(link)).toBe(Page);
				expect(pageOf(link.toUpperCase())).toBe(Page);
				expect(pageOf(pageOf(link))).toBe(Page);
			}
		}),
	);
});

describe("R8: a fixed order", () => {
	const crowd: Career[] = [
		["Ada", "LCK Challengers League", "1999-03-04", "20"],
		["Bo", "LCK Challengers League", "1999-03-04", "20"],
		["Cy", "LCK Challengers League", "2001-03-04", "60"],
		["Di", "Turkish Championship League", "1999-03-04", "40"],
		["Ed", "LoL Development League", "1999-03-04", "40"],
	].map(([link = "", League = "", Birthdate = "", Games = ""]) => ({
		link,
		person: { Birthdate },
		stats: [statsRow(link, 2021, { League, Games })],
	}));

	test("by region, level of today, age and id", () => {
		const players = build(crowd);
		expect(players.map(({ region }) => region)).toEqual([
			"LCK",
			"LCK",
			"LCK",
			"LPL",
			"LEC",
		]);
		const korea = players.filter(({ region }) => region === "LCK");
		expect(korea.map(({ levelToday }) => levelToday)).toEqual(
			korea.map(({ levelToday }) => levelToday).sort((a, b) => b - a),
		);
		const tied = korea.filter(({ id }) => id !== "Cy");
		expect(ids(tied)).toEqual(["Ada", "Bo"]);
	});

	test("property: the order of the answers does not change the file", async () => {
		const expected = JSON.stringify(build(crowd));
		await fc.assert(
			fc.property(
				fc.shuffledSubarray(crowd, { minLength: crowd.length }),
				(shuffled) => {
					expect(JSON.stringify(build(shuffled))).toBe(expected);
				},
			),
			{ numRuns: 10 },
		);
	});
});
