import { type NewsFigure, ROLES } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { EMPTY_STAT_SUMS } from "../../stats/sums";
import type { AwardRows } from "../awards";
import {
	ended,
	LEAGUE,
	moved,
	opened,
	opening,
	series,
	week,
	withTitles,
	YEAR,
} from "./news.fixtures";
import type { NewsFile } from "./read";

// Plan 22 (#2043): what the screen gets to draw each item with.

/** A league whose five best are those of `team`, its mid the first. */
function bestOf(team: string): AwardRows {
	const key = { year: YEAR, competition: LEAGUE, team };
	const lines = ROLES.map((role) => ({
		...key,
		...{ player: `${team}-${role}`, role, games: 4, wins: 4 },
		best: role === "mid" ? 4 : 0,
	}));
	return {
		honours: [{ ...key, position: opening.length + 1, mvp: null }],
		placings: [{ ...key, stage: "final", rank: 1, position: 0 }],
		rosters: lines,
		players: lines.map((line) => ({
			...{ ...EMPTY_STAT_SUMS, ...line, champion: "x", rating: 320 },
			participation: 0,
		})),
		teams: [{ ...key, games: 4 }],
	};
}

type LineupFigure = Extract<NewsFigure, { kind: "lineup" }>;
type SeriesFigure = Extract<NewsFigure, { kind: "series" }>;

describe("what the screen draws of an item", () => {
	it.each<[number, number]>([
		[2, 0],
		[2, 1],
		[3, 1],
	])("is a series of %i–%i with the best player of each club", (won, lost) => {
		const line = (player: string, club: string, rating: number) => ({
			...{ player, team: club, rating, champion: "x" },
			...{ kills: 0, deaths: 0, assists: 0, gold: 0, participation: 0 },
		});
		const played = [
			series(["shoal", "breakwater"], [won, lost]),
			series(["breakwater", "sunspoke"], [2, 1]),
		];
		const withGames = (file: NewsFile): NewsFile => ({
			...file,
			newsRows: (...args) => {
				const rows = file.newsRows(...args);
				return {
					...rows,
					series: rows.series
						.filter(({ team }) => team === "shoal")
						.map((row) => ({ ...row, expected: 1830 })),
				};
			},
			newsGames: (position, count) => {
				// Those of the other series, for the team of the week.
				if (position !== opening.length) return [];
				expect(count).toBe(won + lost);
				return [1, 2].map((game) => ({
					type: "match.ended",
					position: position - game,
					players: [
						line("shoal-top", "shoal", 60),
						line("shoal-mid", "shoal", game === 1 ? 90 : 50),
						line("breakwater-bot", "breakwater", 40),
						line("breakwater-mid", "breakwater", 30),
					],
				}));
			},
		});
		expect(week(played, { file: withGames }).items[0]?.figure).toEqual({
			kind: "series",
			sides: [
				{ club: "shoal", player: "shoal-mid", games: won },
				{ club: "breakwater", player: "breakwater-bot", games: lost },
			],
			chance: 1830,
		});
	});

	it("is the final of a title, only if its champion won the last series", () => {
		const told = (winner: string) => {
			const facts = [
				series(["breakwater", "sunspoke"], [3, 0]),
				series([winner, "breakwater"], [3, 1]),
				ended,
			];
			const file = withTitles([[opening.length + 2, "shoal"]]);
			return week(facts, { file }).items.find((item) => item.class === "title");
		};
		const item = told("shoal");
		expect(item).toMatchObject({
			template: "titleMvp",
			values: { club: "shoal", rival: "breakwater", score: [3, 1] },
		});
		expect((item?.figure as SeriesFigure | undefined)?.sides).toMatchObject([
			{ club: "shoal", games: 3 },
			{ club: "breakwater", games: 1 },
		]);
		// Another series came last, as one for the third place.
		const other = told("sunspoke");
		expect(other).toMatchObject({ template: "title", figure: null });
		expect(other?.values).toEqual({ club: "shoal", competition: LEAGUE });
	});

	it("is the five of the season, in lineup order", () => {
		const file = (known: NewsFile): NewsFile => ({
			...withTitles([[opening.length + 1, "shoal"]])(known),
			awardRows: () => bestOf("shoal"),
		});
		const item = week([moved("shoal-top", {}), ended], { file }).items.find(
			(told) => told.class === "awards",
		);
		const players = ROLES.map((role) => `shoal-${role}`);
		expect(item?.values).toMatchObject({ player: "shoal-mid", players });
		const five = ROLES.map((role) => ({
			...{ player: `shoal-${role}`, club: "shoal", role },
		}));
		expect(item?.figure).toEqual({ kind: "lineup", players: five });
	});

	it("gives each of the five the club he played for, whatever his club now", () => {
		// The top played for three clubs, in another league and another year too.
		const known = bestOf("shoal");
		const [top, ...rest] = known.rosters;
		if (!top) throw new Error("no top");
		const rosters = [
			{ ...top, team: "breakwater", games: 1, wins: 1 },
			{ ...top, games: 3, wins: 3 },
			{ ...top, team: "sunspoke", competition: "other", games: 9 },
			{ ...top, team: "sunspoke", year: YEAR - 1, games: 9 },
			{ ...top, team: "sunspoke", role: "mid", games: 2 },
			...rest,
		];
		const file = (facts: NewsFile): NewsFile => ({
			...withTitles([[opening.length + 1, "shoal"]])(facts),
			awardRows: () => ({ ...known, rosters }),
		});
		// He signs for another club the same week.
		const signs = moved("shoal-top", { to: "forge" });
		const { items } = week([signs, ended], { file });
		const item = items.find((told) => told.class === "awards");
		expect((item?.figure as LineupFigure | undefined)?.players[0]).toEqual({
			...{ player: "shoal-top", club: "shoal", role: "top" },
		});
	});

	it("says until when someone signs, once the fact does", () => {
		const { items } = week([moved("shoal-top", { untilSeason: 2028 })]);
		expect(items[0]?.figure).toMatchObject({ kind: "move", until: 2028 });
	});

	it("says which club a free agent of this week has left", () => {
		const { items } = week([
			{
				...{ type: "contract.expired", day: 11 },
				...{ player: "shoal-top", team: "shoal" },
			},
			moved("shoal-top", { from: null, untilSeason: YEAR + 1 }),
		]);
		expect(items.map(({ figure }) => figure)).toEqual([
			{
				...{ kind: "move", from: "shoal", to: "breakwater" },
				until: YEAR + 1,
			},
		]);
	});

	it("says whom someone leaves with no club to go to", () => {
		for (const type of ["contract.expired", "contract.released"]) {
			const left = { type, day: 11, player: "shoal-top", team: "shoal" };
			expect(week([left]).items[0]?.figure).toEqual({
				...{ kind: "move", from: "shoal", to: null, until: null },
			});
		}
	});

	it("says where a head coach comes from, and until when", () => {
		const signed = {
			...{ type: "staff.signed", day: 11, person: "coach-a", fee: 0 },
			...{ from: "shoal", to: "breakwater", post: { role: "headCoach" } },
			contract: { salary: 100_000, untilSeason: YEAR + 2 },
		};
		expect(week([signed]).items[0]).toMatchObject({
			template: "coachFrom",
			figure: {
				...{ kind: "move", from: "shoal", to: "breakwater" },
				until: YEAR + 2,
			},
		});
	});

	it("is the clubs of the league by their fans, the user's marked", () => {
		const budget = opening.find(
			({ type }) => type === "finance.budgetSet",
		) as unknown as {
			clubs: { team: string; income: { parts: object } }[];
		};
		const fans: Record<string, number> = { forge: 200, shoal: 300 };
		const clubs = budget.clubs.map((club) => ({
			...club,
			income: {
				...club.income,
				parts: { ...club.income.parts, fans: fans[club.team] ?? 100 },
			},
			fans: {
				place: 1,
				previousPlace: club.team === "shoal" ? 2 : 1,
				parts: { result: 0, titles: 0, rivals: 0, squad: 0, balance: 0 },
			},
		}));
		const { items } = week([
			moved("shoal-top", {}),
			{ type: "finance.budgetSet", season: YEAR, clubs },
		]);
		const item = items.find((told) => told.class === "fans");
		const row = (club: string, place: number, value: number) => ({
			...{ club, place, value },
			own: club === "forge",
		});
		const { teams } = opened.season.season?.graph ?? { teams: new Map() };
		const rest = clubs
			.map(({ team }) => team)
			.filter((team) => teams.get(team)?.competition === LEAGUE && !fans[team])
			.sort();
		expect(rest.length).toBeGreaterThan(0);
		expect(item?.figure).toEqual({
			...{ kind: "table", unit: "fans" },
			rows: [
				row("shoal", 1, 300),
				row("forge", 2, 200),
				...rest.map((team, index) => row(team, index + 3, 100)),
			],
		});
	});
});
