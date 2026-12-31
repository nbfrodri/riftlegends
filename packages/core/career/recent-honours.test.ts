import type { HonourCompetition, RealHonours } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { roundHalfEven } from "../math/int";
import {
	careerOf,
	change,
	contractIn,
	marketCareer,
	marketOf,
	sign,
} from "./market.fixtures";
import { contractFor, playerIn, situationOf } from "./market-people";
import { fairSalary, valueIn } from "./market-value";
import { playerRow } from "./market-views.fixtures";
import type { CareerRows } from "./player-record";
import { recentHonours } from "./recent-honours";

// Plan 30, D6 of fans and prestige (#2020): what a player won in the last two
// seasons, before the career and in it, and what reads it.

const STAR = "shoal-mid";
const YEAR = 2026;

const event = (
	year: number,
	kind: HonourCompetition["event"],
): HonourCompetition => ({
	year,
	event: kind,
	name: `${kind} ${year}`,
	champion: { name: "Old", id: "old" },
});
/** A title a year from 2023 on, and an MVP and a first team in each. */
const honours: RealHonours = {
	competitions: [
		event(2023, "worlds"),
		event(2024, "league"),
		event(2025, "msi"),
		event(2026, "worlds"),
	],
	players: [
		{
			player: STAR,
			titles: [0, 1, 2, 3],
			lostFinals: [],
			awards: [
				[0, "leagueMvp"],
				[1, "leagueMvp"],
				[1, "finalsMvp"],
				[1, "allPro2"],
				[2, "allPro1"],
				[3, "leagueMvp"],
			],
			starterYears: [],
		},
	],
};

/** The league of the career in `year`, won by Shoal with its star the MVP. */
function wonBy(player: string, league: string, year: number): CareerRows {
	const key = { year, competition: league };
	const row = { ...key, player, role: "mid" as const, games: 20 };
	return {
		honours: [{ ...key, team: "shoal", position: 9, mvp: null }],
		placings: [{ ...key, team: "shoal", stage: "end", rank: 1, position: 9 }],
		rosters: [{ ...row, team: "shoal", wins: 20, best: 20 }],
		players: [{ ...row, rating: 1400, kills: 0, deaths: 0, assists: 0 }],
		teams: [{ ...key, team: "shoal", games: 20 }],
	};
}

function starCareer(real: RealHonours | null = honours) {
	const game = marketCareer();
	const { content } = careerOf(game);
	if (real)
		change(game, { content: { ...content, honours: real, season: YEAR } });
	return game;
}
const leagueIn = (game: ReturnType<typeof marketCareer>) =>
	[...marketOf(game).season.graph.leagues][0] ?? "";
/** The market as the season of `year` finds it. */
const inYear = (game: ReturnType<typeof marketCareer>, year: number) => {
	const state = marketOf(game);
	return { ...state, season: { ...state.season, year } };
};

const NOTHING = {
	titles: { league: 0, international: 0 },
	awards: { leagueMvp: 0, allPro1: 0 },
};

describe("what a player won lately", () => {
	it("asks only for recent seasons with the same result for every player", () => {
		const game = starCareer();
		const league = leagueIn(game);
		const old = wonBy("forge-mid", league, YEAR);
		const recent = wonBy(STAR, league, YEAR + 1);
		const full = {
			honours: [...old.honours, ...recent.honours],
			placings: [...old.placings, ...recent.placings],
			rosters: [...old.rosters, ...recent.rosters],
			players: [...old.players, ...recent.players],
			teams: [...old.teams, ...recent.teams],
		};
		const read = () => {
			const state = inYear(game, YEAR + 3);
			return state.career.content.content.players.map(({ id }) =>
				recentHonours(state, id),
			);
		};
		change(game, { recordRows: () => full });
		const expected = read();
		expect(expected.some((won) => won.titles.league > 0)).toBe(true);
		change(game, {
			recordRows: (fromYear) => {
				expect(fromYear).toBe(YEAR + 1);
				return recent;
			},
		});
		expect(read()).toEqual(expected);
	});

	it("counts the two seasons before the one in play, real ones before the career", () => {
		expect(recentHonours(marketOf(starCareer()), STAR)).toEqual({
			titles: { league: 1, international: 1 },
			awards: { leagueMvp: 1, allPro1: 1 },
		});
	});

	it("forgets each one two seasons later", () => {
		const game = starCareer();
		expect(recentHonours(inYear(game, 2027), STAR)).toEqual({
			titles: { league: 0, international: 1 },
			awards: { leagueMvp: 0, allPro1: 1 },
		});
		expect(recentHonours(inYear(game, 2028), STAR)).toEqual(NOTHING);
	});

	it("counts what he wins in the career as soon as it is saved", () => {
		const game = starCareer(null);
		expect(recentHonours(marketOf(game), STAR)).toEqual(NOTHING);
		const rows = wonBy(STAR, leagueIn(game), YEAR);
		change(game, { recordRows: () => rows });
		const won = {
			titles: { league: 1, international: 0 },
			awards: { leagueMvp: 1, allPro1: 1 },
		};
		expect(recentHonours(marketOf(game), STAR)).toEqual(won);
		expect(recentHonours(inYear(game, YEAR + 2), STAR)).toEqual(won);
		expect(recentHonours(inYear(game, YEAR + 3), STAR)).toEqual(NOTHING);
	});

	it("counts a league once a year, however many splits it had", () => {
		const won = (year: number, names: readonly string[]) => {
			const competitions = names.map((name) => ({
				...event(year, "league"),
				name,
			}));
			const all = names.map((_, index) => index);
			const player = {
				player: STAR,
				titles: all,
				lostFinals: [],
				awards: all.flatMap((index): [number, "leagueMvp" | "allPro1"][] => [
					[index, "leagueMvp"],
					[index, "allPro1"],
				]),
				starterYears: [],
			};
			return recentHonours(
				marketOf(starCareer({ competitions, players: [player] })),
				STAR,
			);
		};
		const times = (count: number) => ({
			titles: { league: count, international: 0 },
			awards: { leagueMvp: count, allPro1: count },
		});
		const splits = ["LEC 2025 Winter", "LEC 2025 Spring", "LEC 2025 Summer"];
		expect(won(2025, splits)).toEqual(times(1));
		// The LTA was one league, with a split for each half of it.
		expect(
			won(2025, ["LTA North 2025 Split 2", "LTA 2025 Championship"]),
		).toEqual(times(1));
		expect(won(2025, ["LEC 2025 Winter", "LCK 2025"])).toEqual(times(2));
	});

	it("is nothing for anyone else, or in a career without real honours", () => {
		expect(recentHonours(marketOf(starCareer()), "forge-mid")).toEqual(NOTHING);
		expect(recentHonours(marketOf(starCareer(null)), STAR)).toEqual(NOTHING);
	});
});

describe("who reads it", () => {
	const plain = starCareer(null);
	const famous = starCareer();
	const league = leagueIn(plain);
	const star = (game: typeof plain) => {
		const player = playerIn(marketOf(game), STAR as never);
		if (!player) throw new Error("no star");
		return player;
	};
	const worth = (game: typeof plain) =>
		valueIn(marketOf(game), star(game), league);

	it("is worth the 25 % of the cap more, and nobody else is", () => {
		expect(worth(famous) / worth(plain)).toBeCloseTo(1.25, 4);
		expect(playerRow(famous, "breakwater-mid")).toEqual(
			playerRow(plain, "breakwater-mid"),
		);
	});

	it("the salary he asks for, the market's range and a new clause follow", () => {
		const value = worth(famous);
		const { fairSalary: asked } = situationOf(
			marketOf(famous),
			star(famous),
			"forge",
			0,
		);
		expect(asked).toBe(fairSalary(value, league));
		const range = playerRow(famous, STAR)?.value;
		expect(range?.min).toBeLessThanOrEqual(value);
		expect(range?.max).toBeGreaterThanOrEqual(value);
		const terms = { salary: 1000, years: 1 };
		expect(
			contractFor(marketOf(famous), star(famous), "forge", terms).buyout,
		).toBe(roundHalfEven(value * 5, 4));
	});

	it("leaves the contracts already signed as they were", () => {
		expect(careerOf(famous).contracts).toEqual(careerOf(plain).contracts);
		sign(famous, STAR, { buyout: 1234 });
		famous.query("market.players", {});
		expect(contractIn(famous, STAR)?.buyout).toBe(1234);
	});

	it("says it in the breakdown of the value", () => {
		const partsOf = (game: typeof plain) =>
			(
				game.query("market.appraisal", { player: STAR }).reasons as {
					part: string;
				}[]
			).map(({ part }) => part);
		expect(partsOf(famous)).toEqual(
			expect.arrayContaining(["level", "titles"]),
		);
		expect(partsOf(plain)).not.toContain("titles");
		const [player] = honours.players;
		if (!player) throw new Error("no star");
		const awarded = starCareer({
			...honours,
			players: [{ ...player, titles: [] }],
		});
		expect(partsOf(awarded)).toContain("awards");
		expect(partsOf(awarded)).not.toContain("titles");
	});
});
