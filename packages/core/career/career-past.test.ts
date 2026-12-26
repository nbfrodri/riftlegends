import type { AiManager, RealHonours } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import {
	managerClubs,
	type PastRows,
	playerAwards,
	playerClubs,
	type SeasonDay,
	userClubs,
	worldPoints,
} from "./career-past";
import type { Move } from "./history";
import { leagueDays } from "./league-days";
import { careerOf, change, marketCareer, marketOf } from "./market.fixtures";
import { type CareerRows, NO_ROWS } from "./player-record";
import { foldClubMoves } from "./residency";

// Plan 55, §5 (#2085): what a command reads of the career's past, as it was
// when the day before closed. The host gives the rows; here they are made up.

const STAR = "shoal-mid";
const YEAR = 2026;

const honours: RealHonours = {
	competitions: [
		{
			year: 2024,
			event: "worlds",
			name: "Worlds 2024",
			champion: { name: "Old Shoal", id: "shoal" },
		},
		// Won with a club that is gone, and in the year the career plays.
		{
			year: 2023,
			event: "msi",
			name: "MSI 2023",
			champion: { name: "Gone", id: "gone" },
		},
		{
			year: YEAR,
			event: "msi",
			name: "MSI 2026",
			champion: { name: "Shoal", id: "shoal" },
		},
	],
	players: [
		{
			player: STAR,
			titles: [0, 1, 2],
			lostFinals: [],
			awards: [
				[0, "finalsMvp"],
				[2, "finalsMvp"],
			],
			starterYears: [],
		},
	],
};

const NOTHING: PastRows = {
	rankingPoints: () => undefined,
	recordRows: () => NO_ROWS,
	managerRows: () => ({ managers: [], placings: [], honours: [] }),
	trajectoryRows: () => ({ trajectory: [], honours: [] }),
};

const base = marketCareer();
const { season } = marketOf(base);
const league = [...season.graph.leagues][0] ?? "";
const { first, last } = leagueDays(season, league, YEAR);

/** The state of the career with these rows, moves of the star and managers. */
function stateWith({
	rows = {},
	moves = [],
	managers = [],
	year = YEAR,
	team = "forge",
}: {
	rows?: Partial<PastRows>;
	moves?: readonly (readonly [year: number, day: number, to: string | null])[];
	managers?: readonly AiManager[];
	year?: number;
	team?: string;
} = {}) {
	const game = marketCareer();
	const career = careerOf(game);
	let from: string | null = "shoal";
	const made = moves.map(([movedIn, day, to], position): Move => {
		const move = { position, year: movedIn, day, person: STAR, from, to };
		from = to;
		return { ...move, kind: "player", post: null };
	});
	change(game, {
		team,
		managers,
		content: { ...career.content, honours, season: YEAR },
		clubMoves: foldClubMoves(new Map(), made),
		season: { ...career.season, season: { ...season, year } },
	});
	const { state } = game.session();
	const past = () => ({ ...NOTHING, ...rows });
	return { ...state, setup: { ...state.setup, past } };
}

/** The league of `year`, won by `team` with the star in it. */
function leagueWon(year: number, team: string): CareerRows {
	const key = { year, competition: league };
	const row = { ...key, player: STAR, role: "mid" as const, games: 20 };
	return {
		honours: [{ ...key, team, position: 9, mvp: null }],
		placings: [{ ...key, team, stage: "end", rank: 1, position: 9 }],
		rosters: [{ ...row, team, wins: 20, best: 20 }],
		players: [{ ...row, rating: 1400, kills: 0, deaths: 0, assists: 0 }],
		teams: [{ ...key, team, games: 20 }],
	};
}
const on = (year: number, day: number): SeasonDay => ({ year, day });
const yearsOf = (clubs: ReturnType<typeof playerClubs>) =>
	Object.fromEntries(
		clubs
			.filter(({ club }) => club !== "gone")
			.map(({ club, years }) => [club, years]),
	);

describe("the points of the world ranking", () => {
	it("are the host's, and the opening ones before there are any", () => {
		const points = new Map([["forge", 1600]]);
		const known = stateWith({ rows: { rankingPoints: () => points } });
		expect(worldPoints(known, on(YEAR, first))).toBe(points);
		const opening = worldPoints(stateWith(), on(YEAR, first));
		expect([...opening.keys()].sort()).toEqual(
			[...season.graph.teams.keys()].sort(),
		);
	});

	it("asks the host for the day it is told", () => {
		const asked: SeasonDay[] = [];
		const state = stateWith();
		const past = (before: SeasonDay) => {
			asked.push(before);
			return NOTHING;
		};
		worldPoints({ ...state, setup: { ...state.setup, past } }, on(YEAR, 40));
		expect(asked).toEqual([on(YEAR, 40)]);
	});
});

describe("the clubs of a player", () => {
	it("count a season once its league has played a day", () => {
		const at = (day: number) =>
			yearsOf(playerClubs(stateWith(), STAR, on(YEAR, day))).shoal;
		expect(at(first)).toEqual([]);
		expect(at(first + 1)).toEqual([YEAR]);
	});

	it("give the season to both clubs of a move halfway, and to one of a move before or after it", () => {
		const clubs = (day: number, before = on(YEAR + 1, -30)) =>
			yearsOf(
				playerClubs(
					stateWith({ moves: [[YEAR, day, "breakwater"]] }),
					STAR,
					before,
				),
			);
		expect(clubs(-20)).toEqual({ shoal: [], breakwater: [YEAR] });
		expect(clubs(first + 20)).toEqual({ shoal: [YEAR], breakwater: [YEAR] });
		expect(clubs(last)).toEqual({ shoal: [YEAR] });
		// Signed the day before: he is there from today on.
		expect(clubs(first + 20, on(YEAR, first + 21))).toEqual({
			shoal: [YEAR],
		});
	});

	it("add up the seasons of each stay, and none without a club", () => {
		const state = stateWith({
			year: YEAR + 4,
			moves: [
				[YEAR + 1, -20, "breakwater"],
				[YEAR + 2, -20, null],
				[YEAR + 3, -20, "shoal"],
			],
		});
		expect(yearsOf(playerClubs(state, STAR, on(YEAR + 4, last + 1)))).toEqual({
			shoal: [YEAR, YEAR + 3, YEAR + 4],
			breakwater: [YEAR + 1],
		});
	});

	it("put each title in its club, the real ones only from before the career", () => {
		const state = stateWith({
			year: YEAR + 1,
			moves: [[YEAR, -20, "breakwater"]],
			rows: { recordRows: () => leagueWon(YEAR, "breakwater") },
		});
		expect(playerClubs(state, STAR, on(YEAR + 1, -30))).toEqual([
			{
				club: "breakwater",
				years: [YEAR],
				titles: [{ year: YEAR, event: "league", competition: league }],
			},
			{
				club: "shoal",
				years: [],
				titles: [{ year: 2024, event: "worlds", competition: "Worlds 2024" }],
			},
			{
				club: "gone",
				years: [],
				titles: [{ year: 2023, event: "msi", competition: "MSI 2023" }],
			},
		]);
	});

	it("are none for somebody the career does not know", () => {
		expect(playerClubs(stateWith(), "nobody", on(YEAR, last))).toEqual([]);
	});
});

it("gives the awards of a player, real and of the career", () => {
	const recordRows = () => leagueWon(YEAR, "shoal");
	const state = stateWith({ rows: { recordRows } });
	const awards = playerAwards(state, STAR, on(YEAR, last + 1));
	expect(awards.map(({ year, award }) => [year, award])).toEqual([
		[2024, "finalsMvp"],
		[YEAR, "leagueMvp"],
		[YEAR, "allPro1"],
	]);
});

describe("the clubs of a manager", () => {
	const manager = (over: Partial<AiManager> = {}): AiManager => ({
		id: "manager-1",
		nick: "Vexel",
		profile: "steady",
		team: "breakwater",
		since: YEAR,
		start: { level: 5000, placement: 2, teams: 4 },
		records: [],
		...over,
	});
	const opened = (year: number, position: number) => ({
		kind: "season" as const,
		position,
		year,
	});
	const step = { reason: null, manager: "manager-1" };
	const title = (team: string, position: number, year = YEAR) => ({
		year,
		competition: league,
		team,
		position,
		mvp: null,
	});

	it("are his since the career started, with what they won", () => {
		const managers = [manager()];
		const managerRows = () => ({
			managers: [opened(YEAR, 1), opened(YEAR + 1, 50)],
			placings: [],
			honours: [title("breakwater", 40), title("shoal", 60, YEAR + 1)],
		});
		const state = stateWith({
			managers,
			year: YEAR + 1,
			rows: { managerRows },
		});
		const clubs = managerClubs(state, "manager-1", on(YEAR + 1, first + 1));
		expect(clubs).toEqual([
			{
				club: "breakwater",
				years: [YEAR, YEAR + 1],
				titles: [{ year: YEAR, event: "league", competition: league }],
			},
		]);
	});

	it("leave out a club he takes once its league is over, until the next season", () => {
		const managers = [manager({ team: "shoal", since: YEAR + 1 })];
		const day = last;
		const managerRows = () => ({
			managers: [
				opened(YEAR, 1),
				{
					...step,
					kind: "left" as const,
					position: 9,
					year: YEAR,
					day,
					team: "breakwater",
				},
				{
					...step,
					kind: "hired" as const,
					position: 10,
					year: YEAR,
					day,
					team: "shoal",
				},
			],
			placings: [],
			honours: [],
		});
		const state = stateWith({ managers, rows: { managerRows } });
		expect(
			managerClubs(state, "manager-1", on(YEAR + 1, -30)).map((c) => c.club),
		).toEqual(["breakwater"]);
	});

	it("are none for one hired today, whom no saved fact tells of yet", () => {
		const newcomer = manager({ id: `manager-${YEAR * 100 + 1}` });
		const moved = manager({ team: "shoal", since: YEAR + 1 });
		const managers = [newcomer, moved, manager({ id: "manager-2" })];
		// The seasons are saved; the hirings of today are not.
		const managerRows = () => ({
			managers: [opened(YEAR, 1), opened(YEAR + 1, 50)],
			placings: [],
			honours: [],
		});
		const state = stateWith({
			managers,
			year: YEAR + 1,
			rows: { managerRows },
		});
		const today = on(YEAR + 1, last);
		expect(managerClubs(state, newcomer.id, today)).toEqual([]);
		expect(managerClubs(state, moved.id, today)).toEqual([]);
		expect(managerClubs(state, "manager-9", today)).toEqual([]);
	});

	it("are the user's by their own trajectory", () => {
		const trajectoryRows = () => ({
			trajectory: [
				{
					kind: "arrived" as const,
					position: 1,
					year: YEAR,
					team: "forge",
					day: 0,
				},
				{
					kind: "arrived" as const,
					position: 20,
					year: YEAR,
					team: "breakwater",
					day: first + 9,
				},
			],
			honours: [title("breakwater", 40)],
		});
		const state = stateWith({ team: "breakwater", rows: { trajectoryRows } });
		expect(userClubs(state, on(YEAR, last + 1))).toEqual([
			{ club: "forge", years: [YEAR], titles: [] },
			{
				club: "breakwater",
				years: [YEAR],
				titles: [{ year: YEAR, event: "league", competition: league }],
			},
		]);
	});
});
