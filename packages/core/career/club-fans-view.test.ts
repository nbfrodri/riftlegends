import {
	type ClubFans,
	careerClubFans,
	type RealHonours,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { leagueFinances } from "../content/league-finances";
import { YEARLY_FANS_CAP, yearlyFans } from "../finance/fans";
import { type Fixed, SCALE } from "../math/fixed";
import { ceilDiv, idiv, roundHalfEven } from "../math/int";
import type { Career } from "./career";
import { careerCore } from "./career.fixtures";
import { toNextSeries } from "./continue.fixtures";
import type { CareerRows } from "./player-record";
import { careerOf, change } from "./prestige.fixtures";

// Plan 30, fans and prestige, U1 (#2018): what every screen reads of the fans
// of a club, with who is behind each reason.

const LEAGUE = "rift-league";
const tariffs = leagueFinances(LEAGUE).bySeed.map(({ fans }) => fans);
const [first = 0] = tariffs;

const created = (() => {
	const game = careerCore();
	game.send("career.create", { team: "forge", content: "fictional", seed: 7 });
	return game.session();
})();
const {
	career: opened,
	season,
	finances,
} = (() => {
	const game = careerCore();
	game.restore(created);
	return careerOf(game);
})();
const bySeed = [...season.graph.teams.values()]
	.sort((a, b) => a.rank - b.rank)
	.map(({ id }) => id);
const [seed1 = "", seed2 = "", seed3 = "", seed4 = ""] = bySeed;
const YEAR = season.year;

type Parts = Partial<ClubFans["parts"]>;
type Move = Parts & { place?: number };
const NONE = { result: 0, titles: 0, rivals: 0, squad: 0, balance: 0 };
const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

/** The preseason after the first one, in which these clubs moved. */
function nextYear(
	moves: Readonly<Record<string, Move>>,
	rows?: CareerRows,
	content = opened.content,
) {
	const game = careerCore();
	game.restore(created);
	const clubs = new Map(
		[...finances.clubs].map(([team, club]) => {
			const { place, ...moved } = moves[team] ?? {};
			const parts = { ...NONE, ...moved };
			const seed = bySeed.indexOf(team);
			const { income } = club.budget;
			const fans = (tariffs[seed] ?? 0) + sum(Object.values(parts));
			return [
				team,
				{
					...club,
					budget: {
						...club.budget,
						income: { ...income, parts: { ...income.parts, fans } },
						fans: { place: place ?? seed + 1, previousPlace: seed + 1, parts },
					},
				},
			];
		}),
	);
	const patch: Partial<Career> = {
		content,
		finances: { ...finances, season: YEAR + 1, clubs },
		season: { ...opened.season, season: { ...season, year: YEAR + 1 } },
		recordRows: rows && (() => rows),
	};
	change(game, patch);
	return (team = "forge") =>
		careerClubFans.parse(game.query("career.clubFans", { team }));
}

/** Everyone won the league in the order of `teams`, which is its final too. */
const leagueWonBy = (teams: readonly string[]): CareerRows => ({
	honours: [
		{
			year: YEAR,
			competition: LEAGUE,
			team: teams[0] ?? "",
			position: 9,
			mvp: { player: "x" } as CareerRows["honours"][number]["mvp"],
		},
	],
	// By the names of their stages, as they are saved: the playoffs go first,
	// and the regular season, which this one turns around, counts less.
	placings: ["playoffs", "regular"].flatMap((stage) =>
		(stage === "playoffs" ? teams : [...teams].reverse()).map(
			(team, index) => ({
				year: YEAR,
				competition: LEAGUE,
				stage,
				team,
				rank: index + 1,
				position: 9,
			}),
		),
	),
	rosters: [],
	players: [],
	teams: [],
});

describe("the fans of a club in its first season", () => {
	it("are those of its seed, and nothing has moved them", () => {
		const game = careerCore();
		game.restore(created);
		const view = careerClubFans.parse(
			game.query("career.clubFans", { team: seed3 }),
		);
		expect(view).toMatchObject({
			season: YEAR,
			team: seed3,
			league: LEAGUE,
			place: 3,
			preseason: true,
			moved: null,
		});
		expect(view.clubs.map(({ team }) => team)).toEqual(bySeed);
		expect(view.clubs.map(({ fans }) => fans)).toEqual(tariffs);
		const { fans = 0, sponsorship = 0 } =
			finances.clubs.get(seed3)?.budget.income.parts ?? {};
		expect(view.income).toBe(fans + sponsorship);
		expect(view.share).toBe(
			roundHalfEven((tariffs[2] ?? 0) * 10_000, sum(tariffs)),
		);
	});

	it("are no longer news once a day has been played", () => {
		const game = careerCore();
		game.restore(created);
		const preseason = () =>
			careerClubFans.parse(game.query("career.clubFans", { team: seed3 }))
				.preseason;
		expect(preseason()).toBe(true);
		toNextSeries(game);
		expect(preseason()).toBe(true);
		const { day } = game.query("season.overview", {}) as { day: number };
		const [pending] = game.send("season.playDay", { day });
		expect(pending?.type).toBe("competition.seriesPending");
		expect(preseason()).toBe(true);
		game.send("season.simulateSeries", { series: pending?.series });
		expect(preseason()).toBe(false);
	});

	it("answers null for a club of no league and before the career", () => {
		const game = careerCore();
		expect(game.query("career.clubFans", { team: seed1 })).toBeNull();
		game.restore(created);
		expect(game.query("career.clubFans", { team: "nobody" })).toBeNull();
	});
});

describe("why the fans of a club moved", () => {
	it("uses the yearly gain limit for both reason weights and trends", () => {
		const clubs = tariffs.map((fans, index) => ({
			team: bySeed[index] ?? "",
			fans,
			placement: tariffs.length - index,
			honours: (index === tariffs.length - 1 ? 23 * SCALE : 0) as Fixed,
			squad: 0 as Fixed,
		}));
		const winner = yearlyFans(tariffs, clubs).at(-1);
		const cap = (winner?.fans ?? 0) - (tariffs.at(-1) ?? 0);
		expect(cap).toBe(idiv(first * YEARLY_FANS_CAP, SCALE));

		const explain = (result: number) =>
			nextYear({ [seed3]: { result } })(seed3).moved;
		const heavy = ceilDiv(cap, 2);
		expect(explain(heavy - 1)?.main?.weight).toBe(2);
		expect(explain(heavy)?.main?.weight).toBe(3);
		const notable = idiv(cap * 9, 100);
		expect(explain(notable - 1)?.trend).toBe("steady");
		expect(explain(notable)?.trend).toBe("grows");
	});

	it("U1: every reason in dollars adds up to the change, the first counts most", () => {
		const parts = { result: 30_000, rivals: -9_000, squad: 2_000, balance: 1 };
		const { moved, place } = nextYear({
			[seed2]: { place: 3 },
			[seed3]: { ...parts, place: 2 },
		})(seed3);
		expect(place).toBe(2);
		expect(moved?.previousPlace).toBe(3);
		expect(moved?.reasons.map(({ key }) => key)).toEqual([
			"result",
			"rivals",
			"squad",
			"balance",
		]);
		expect(sum(moved?.reasons.map(({ amount }) => amount) ?? [])).toBe(
			moved?.change.fans,
		);
		expect(moved?.change.fans).toBe(23_001);
	});

	it("weighs each against the most a club can move in a year", () => {
		const at = (percent: number) => roundHalfEven(first * 8 * percent, 10_000);
		const { moved } = nextYear({
			[seed3]: {
				result: at(60),
				titles: at(30),
				squad: -at(10),
				rivals: -at(1),
			},
		})(seed3);
		expect(moved?.reasons.map(({ key, weight }) => [key, weight])).toEqual([
			["result", 3],
			["titles", 2],
			["squad", 1],
			["rivals", 0],
		]);
	});

	it("tells the change by the reason that goes its way, not by the largest", () => {
		const { moved } = nextYear({
			[seed3]: { result: -50_000, squad: 45_000, titles: 45_000 + 1 },
		})(seed3);
		expect(moved?.main?.key).toBe("titles");
		expect(moved?.trend).toBe("grows");
		const falls = nextYear({ [seed3]: { result: -50_000 } })(seed3).moved;
		expect(falls?.trend).toBe("falls");
		expect(nextYear({})(seed3).moved).toMatchObject({
			trend: "steady",
			main: null,
			reasons: [],
		});
	});

	it("names no reason when the place and the fans go opposite ways", () => {
		// The club above lost more, or the one below won more.
		const up = nextYear({
			[seed3]: { place: 2, squad: -50_000, titles: 9_000 },
		});
		expect(up(seed3).moved).toMatchObject({ trend: "falls", main: null });
		const down = nextYear({
			[seed3]: { place: 4, squad: 50_000, rivals: -9_000 },
		});
		expect(down(seed3).moved).toMatchObject({ trend: "grows", main: null });
	});

	it("names no reason against the change when only the balance goes its way", () => {
		const { moved } = nextYear({
			[seed3]: { titles: 20_000, balance: -60_000 },
		})(seed3);
		expect(moved).toMatchObject({ trend: "falls", main: null });
	});

	it("with the same fans, names the reason that goes with the place", () => {
		const { moved } = nextYear({
			[seed3]: { place: 4, squad: 50_000, result: -50_000 },
		})(seed3);
		expect(moved?.main?.key).toBe("result");
	});

	it("puts whoever won most first, whatever their seeds, and Worlds before a league", () => {
		const league = leagueWonBy([seed4, seed1, seed2, seed3]);
		const [won] = league.honours;
		if (!won) throw new Error("nobody won");
		const view = nextYear(
			{},
			{
				...league,
				honours: [
					...league.honours,
					{ ...won, competition: "worlds", mvp: null },
				],
			},
		);
		expect(view(seed4).moved?.titles).toEqual(["worlds", LEAGUE]);
		expect(view(seed2).moved?.rivals.map(({ team }) => team)).toEqual([
			seed4,
			seed1,
		]);
	});

	it("names who won what; a lost final of a rival counts, never the club itself (#2059)", () => {
		const parts = { titles: 90_000, rivals: -20_000 };
		const view = nextYear(
			{ [seed2]: parts, [seed3]: { rivals: -20_000 } },
			leagueWonBy([seed2, seed3, seed1, seed4]),
		);
		const champion = view(seed2).moved;
		expect(champion).toMatchObject({
			placement: 1,
			titles: [LEAGUE],
			lostFinals: [],
			rivals: [{ team: seed3, titles: [], lostFinals: [LEAGUE] }],
		});
		expect(champion?.reasons.map(({ key, amount }) => [key, amount])).toEqual([
			["titles", 90_000],
			["rivals", -20_000],
		]);
		const finalist = view(seed3).moved;
		expect(finalist).toMatchObject({
			placement: 2,
			titles: [],
			lostFinals: [LEAGUE],
			rivals: [{ team: seed2, titles: [LEAGUE], lostFinals: [] }],
		});
		expect(finalist?.reasons.map(({ key }) => key)).toEqual(["rivals"]);
		expect(view(seed4).moved).toMatchObject({
			placement: 4,
			// Whoever took most goes first.
			rivals: [
				{ team: seed2, titles: [LEAGUE], lostFinals: [] },
				{ team: seed3, titles: [], lostFinals: [LEAGUE] },
			],
		});
	});

	it("names its most used players of the year that closed", () => {
		const rows = leagueWonBy([seed2]);
		const played = [1, 2, 3].map((n) => `${seed3}-${n}`);
		const view = nextYear(
			{ [seed3]: { squad: 10_000 } },
			{
				...rows,
				rosters: played.map((player, index) => ({
					year: YEAR,
					competition: LEAGUE,
					team: seed3,
					player,
					role: "mid",
					games: 10 + index,
					wins: 0,
					best: 0,
				})),
			},
		);
		expect(view(seed3).moved?.squad).toEqual([...played].reverse());
		expect(view(seed4).moved?.squad).toEqual([]);
	});

	it("puts the best known first, also over the 40 points a player can count", () => {
		const honours: RealHonours = {
			competitions: Array.from({ length: 9 }, (_, index) => ({
				year: YEAR - 1,
				event: "worlds",
				name: `Worlds ${index}`,
				champion: { name: "Old", id: "old" },
			})),
			players: [
				["known", 4],
				["star", 5],
			].map(([player, times]) => ({
				player: String(player),
				titles: Array.from({ length: Number(times) }, (_, index) => index),
				lostFinals: [],
				awards: [],
				starterYears: [],
			})),
		};
		const row = {
			year: YEAR,
			competition: LEAGUE,
			team: seed3,
			wins: 0,
			best: 0,
		};
		const rosters = [
			{ ...row, player: "known", role: "mid" as const, games: 11 },
			{ ...row, player: "star", role: "top" as const, games: 10 },
		];
		const view = nextYear(
			{},
			{ ...leagueWonBy([seed2]), rosters },
			{ ...opened.content, honours },
		);
		expect(view(seed3).moved?.squad).toEqual(["star", "known"]);
	});

	it("reads the year that closed once, however often it is asked", () => {
		let reads = 0;
		const rows = leagueWonBy([seed2]);
		const view = nextYear(
			{},
			{
				...rows,
				get rosters() {
					reads++;
					return rows.rosters;
				},
			},
		);
		const before = view(seed3);
		const once = reads;
		expect(view(seed3)).toEqual(before);
		expect(reads).toBe(once);
		expect(once).toBeGreaterThan(0);
	});

	it("tells what the sponsors move with them, from what they paid last season", () => {
		const same = nextYear({});
		expect(same(seed1).moved?.change).toEqual({ fans: 0, sponsorship: 0 });
		// Budgets worked out again for the same fans would pay the same.
		expect(same(seed4).moved?.change).toEqual({ fans: 0, sponsorship: 0 });
	});

	it("tells the board's request of now and of the place it had", () => {
		const { moved } = nextYear({ [seed3]: { place: 1 } })(seed3);
		expect(moved?.asked).toEqual({ now: "final", before: "top4" });
	});
});
