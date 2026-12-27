import type {
	CareerHistory,
	CareerTeamHistory,
	HistoryPlayer,
	HistorySplit,
	HistoryTitle,
} from "@rift-legends/contracts";
import { createI18n } from "@rift-legends/i18n";
import { expect, test } from "vitest";
import {
	allProOf,
	bestYears,
	clubYear,
	competitionsIn,
	editionOf,
	firstOpen,
	readYear,
	resultsOf,
	teamYears,
	wonBy,
} from "./from-queries";

// The one place that knows the shape of the core's answers (#1722).

const names = {
	t: (await createI18n("es-ES")).t,
	teamName: (id: string) => (id === "g2" ? "G2 Esports" : id),
};
const title = (more: Partial<HistoryTitle> = {}): HistoryTitle => ({
	year: 2026,
	event: "league",
	tournament: "LEC",
	competition: "LEC",
	split: "summer",
	champion: { team: "g2", club: "g2" },
	runnerUp: { team: "Fnatic", club: "Fnatic" },
	score: [3, 1],
	...more,
});
const player = (
	id: string,
	role: HistoryPlayer["role"],
	best: number | null = null,
): HistoryPlayer => ({ id, handle: id, role, games: null, best });
const split = (more: Partial<HistorySplit> = {}): HistorySplit => ({
	...title(),
	final: { series: "lec/final", stage: "playoffs", day: 200 },
	lineup: [],
	others: [],
	substitutes: [],
	coach: null,
	mvp: null,
	finalMvp: null,
	places: [],
	...more,
});
const year = (more: Partial<CareerHistory> = {}): CareerHistory => ({
	year: 2026,
	real: false,
	splits: [],
	allPro: [],
	inPlay: [],
	...more,
});

test("a club is called as the content calls it, or as it was called then", () => {
	expect(editionOf(names, title())?.champion).toEqual({
		id: "g2",
		name: "G2 Esports",
		team: "g2",
	});
	expect(
		editionOf(names, title({ champion: { team: "SK Telecom T1", club: "T1" } }))
			?.champion,
	).toEqual({ id: "T1", name: "SK Telecom T1", team: "SK Telecom T1" });
});

test.each([
	["summer", "LEC", { name: "Summer Split", short: "Summer" }],
	[null, "EU LCS 2018 Spring", { name: "Spring Split", short: "Spring" }],
	[null, "CBLOL 2023 Split 1", { name: "Split 1", short: "Split 1" }],
	[null, "LEC 2025", null],
	[null, "LEC", null],
	[null, "LEC 2023 Finals", { name: "LEC Finals", short: "Finals", own: true }],
] as const)("the split %s of «%s»", (id, competition, expected) => {
	expect(editionOf(names, title({ split: id, competition }))?.split).toEqual(
		expected,
	);
});

test.each([
	["Rogue (European Team)", "Rogue"],
	["LYON (2024 American Team)", "LYON"],
	["Evil Geniuses.NA", "Evil Geniuses"],
	["Gen.G", "Gen.G"],
])("%s is called %s, and its crest keeps its whole name", (team, name) => {
	expect(
		editionOf(names, title({ champion: { team, club: team } }))?.champion,
	).toEqual({ id: team, name, team });
});

test("a year of a league without a split, next to its cup, has the league's name", () => {
	const lck = { tournament: "LCK", split: null, score: null };
	const both = [
		split({ ...lck, competition: "LCK 2025 Cup" }),
		split({ ...lck, competition: "LCK 2025" }),
	];
	const read = (splits: HistorySplit[]) =>
		readYear(names, year({ real: true, splits }), ["LCK"])[0]?.editions.map(
			(edition) => edition.split,
		);
	expect(read(both)).toEqual([
		{ name: "LCK Cup", short: "Cup", own: true },
		{ name: "LCK", short: "LCK", own: true },
	]);
	expect(read(both.slice(1))).toEqual([null]);
});

test("a cell of the wall ends with its competition", () => {
	const result = resultsOf(names, {
		firstSeason: 2026,
		season: 2027,
		titles: [title({ year: 2026 }), title({ year: 2027, split: "winter" })],
		inPlay: [
			{ event: "league", tournament: "LEC", startDay: 1, splits: ["summer"] },
		],
	});
	expect(result("LEC", 2026)?.finished).toBe(true);
	expect(result("LEC", 2027)?.finished).toBe(false);
	expect(result("LEC", 2025)).toBeUndefined();
});

test("a split that gives no title is told apart from the ones that do", () => {
	const spring = split({
		split: "spring",
		tournament: "LCK",
		champion: null,
		runnerUp: null,
		score: null,
	});
	const [lck] = readYear(
		names,
		year({
			splits: [split({ tournament: "LCK", split: "winter" }), spring],
			inPlay: [
				{
					event: "league",
					tournament: "LCK",
					startDay: 10,
					splits: ["summer"],
				},
			],
		}),
		["LCK"],
	);
	expect(lck?.editions.map(({ split }) => split?.short)).toEqual(["Winter"]);
	expect(lck?.untitled).toBe("Spring Split");
	expect(lck?.finished).toBe(false);
	expect(lck?.startDay).toBe(10);
});

test("the photo has the five of the final by role, and who else won it", () => {
	const [lec] = readYear(
		names,
		year({
			splits: [
				split({
					lineup: [
						player("sup", "support"),
						player("top", "top"),
						player("nobody", null),
						player("mid", "mid"),
					],
					others: [{ ...player("other", "top"), games: 4 }],
					substitutes: [{ id: "sub", handle: "Sub" }],
					coach: { id: null, handle: "Dylan" },
					finalMvp: { id: "mid", handle: "mid", line: null },
					places: [
						{ team: "Fnatic", from: 2, to: 2 },
						{ team: "g2", from: 1, to: 1 },
						{ team: "MKOI", from: 3, to: 4 },
					],
				}),
			],
		}),
		["LEC"],
	);
	const [cover] = lec?.covers ?? [];
	expect(cover?.champions?.players.map(({ id }) => id)).toEqual([
		"top",
		"mid",
		"sup",
		"nobody",
	]);
	expect(cover?.champions?.others).toEqual([
		{ id: "other", name: "other", games: 4 },
	]);
	expect(cover?.champions?.coach).toEqual({ id: "Dylan", name: "Dylan" });
	expect(cover?.champions?.finalMvp).toBe("mid");
	expect(cover?.places.map(({ club, place }) => [club.name, place])).toEqual([
		["G2 Esports", 1],
		["Fnatic", 2],
		["MKOI", 3],
	]);
	expect(cover?.final?.series).toBe("lec/final");
});

test("a year of nobody known has no photo", () => {
	const [lec] = readYear(names, year({ splits: [split()] }), ["LEC"]);
	expect(lec?.covers[0]?.champions).toBeNull();
});

test("the screen opens on the competition that weighs most of those that ended", () => {
	const read = (view: CareerHistory) =>
		firstOpen(readYear(names, view, ["worlds", "msi", "LCK", "LEC"]));
	const winter = split({ split: "winter", tournament: "LCK" });
	const ahead = (tournament: string) => ({
		event: "league" as const,
		tournament,
		startDay: 0,
		splits: ["summer"],
	});
	expect(read(year())).toBeNull();
	expect(read(year({ splits: [winter], inPlay: [ahead("LCK")] }))).toBe("LCK");
	// A champion of the year goes before one of a split.
	expect(
		read(year({ splits: [winter, split()], inPlay: [ahead("LCK")] })),
	).toBe("LEC");
	expect(
		read(
			year({
				splits: [
					split(),
					split({ event: "msi", tournament: "msi", split: null }),
				],
			}),
		),
	).toBe("msi");
});

test("the competitions are those of the career, the internationals first", () => {
	const titles = [
		title({ year: 2016, tournament: "LMS" }),
		title({ tournament: "LCS" }),
		title({ tournament: "msi", event: "msi" }),
	];
	expect(
		competitionsIn({
			firstSeason: 2026,
			season: 2027,
			titles,
			inPlay: [
				{ event: "worlds", tournament: "worlds", startDay: 1, splits: [] },
				{ event: "league", tournament: "LCK", startDay: 1, splits: [] },
			],
		}),
	).toEqual(["worlds", "msi", "LCK", "LCS"]);
});

test("a club's titles count every split", () => {
	const titles = [
		title({ split: "winter" }),
		title(),
		title({ champion: { team: "Fnatic", club: "Fnatic" } }),
	];
	expect(wonBy({ titles }, "g2")).toEqual([["LEC", 2]]);
});

type ClubYear = CareerTeamHistory["years"][number];
const clubEntry = (more: Partial<ClubYear> = {}): ClubYear => ({
	year: 2027,
	real: false,
	place: { from: 5, to: 6 },
	titles: [],
	lostFinals: [],
	coach: null,
	five: [],
	...more,
});
const result = (more = {}) => ({
	year: 2027,
	event: "league" as const,
	tournament: "LEC",
	competition: "LEC",
	split: "summer",
	team: "g2",
	club: "g2",
	rival: { team: "Fnatic", club: "Fnatic" },
	...more,
});

test("the year of a club, with the best of its five", () => {
	const read = clubYear(
		names,
		clubEntry({
			titles: [result()],
			five: [player("mid", "mid", 9), player("top", "top", 4)],
		}),
	);
	expect(read.place).toBe(5);
	expect(read.titles[0]?.name).toBe("LEC, Summer Split");
	expect(read.players.map(({ id }) => id)).toEqual(["top", "mid"]);
	expect(read.mvp).toBe("mid");
	// Nobody was the best of a game: nobody stands out.
	const none = clubEntry({ five: [player("mid", "mid", 0)] });
	expect(clubYear(names, none).mvp).toBeNull();
});

test("of a real year, five at most, those of a known role first", () => {
	const five = [
		player("a", null),
		player("b", null),
		...(["support", "bot", "mid", "top"] as const).map((r) => player(r, r)),
	];
	const { players, mvp } = clubYear(names, clubEntry({ real: true, five }));
	expect(players.map(({ id }) => id)).toEqual([
		"top",
		"mid",
		"bot",
		"support",
		"a",
	]);
	expect(mvp).toBeNull();
});

test("one for each role goes before a second one of the same", () => {
	const five = [
		player("Canna", "top"),
		player("Oner", "jungle"),
		player("Cuzz", "jungle"),
		player("Faker", "mid"),
		player("Gumayusi", "bot"),
		player("Keria", "support"),
	];
	expect(
		clubYear(names, clubEntry({ real: true, five })).players.map(
			({ id }) => id,
		),
	).toEqual(["Canna", "Oner", "Faker", "Gumayusi", "Keria"]);
});

test("a year nothing is known of has its place in the row", () => {
	const years = teamYears(names, {
		team: "T1",
		best: [],
		years: [
			clubEntry({ year: 2017, real: true, place: null }),
			clubEntry({ year: 2019, real: true, place: null }),
		],
	});
	expect(years.map(({ year, real }) => [year, real])).toEqual([
		[2017, true],
		[2018, true],
		[2019, true],
	]);
	expect(years[1]?.players).toEqual([]);
});

test("the best years: by what they weigh and, without honours, by place", () => {
	const years = [
		clubEntry({ year: 2024, real: true, place: null }),
		clubEntry({ year: 2025, place: { from: 3, to: 4 } }),
		clubEntry({ year: 2026, titles: [result()] }),
		clubEntry({ year: 2027, place: { from: 2, to: 2 } }),
		clubEntry({ year: 2028, lostFinals: [result()] }),
		clubEntry({ year: 2029, titles: [result()] }),
	].map((entry) => clubYear(names, entry));
	// A final of Worlds can weigh more than a split: the core tells.
	expect(bestYears(years, [2026, 2028, 2029]).map(({ year }) => year)).toEqual([
		2026, 2028, 2029, 2027, 2025,
	]);
});

test("the list of best years keeps every title, and eight years at most without", () => {
	const row = (more: (year: number) => Partial<ClubYear>) =>
		Array.from({ length: 10 }, (_, at) =>
			clubYear(names, clubEntry({ year: 2026 + at, ...more(2026 + at) })),
		);
	const places = row((year) => ({ place: { from: year - 2025, to: 10 } }));
	expect(bestYears(places, []).map(({ year }) => year)).toEqual([
		2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033,
	]);
	const titled = row(() => ({ titles: [result()] }));
	const order = titled.map(({ year }) => year);
	expect(bestYears(titled, order)).toHaveLength(10);
});

test("the ideal teams of a league go by role, and the score is out of tenths", () => {
	const one = (id: string, role: "top" | "mid") => ({
		id,
		handle: id,
		role,
		team: "g2",
		games: 30,
		best: 12,
		rating: 840,
		bonus: 20,
		score: 861,
	});
	const [first] = allProOf(
		names,
		year({
			allPro: [{ league: "LEC", teams: [[one("m", "mid"), one("t", "top")]] }],
		}),
		"LEC",
	);
	expect(first?.map(({ id, score }) => [id, score])).toEqual([
		["t", 86.1],
		["m", 86.1],
	]);
	expect(first?.[0]?.club.name).toBe("G2 Esports");
});
