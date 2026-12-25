import { type ClubFans, careerClubFans } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { leagueFinances } from "../content/league-finances";
import { roundHalfEven } from "../math/int";
import type { Career } from "./career";
import { careerCore } from "./career.fixtures";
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
function nextYear(moves: Readonly<Record<string, Move>>, rows?: CareerRows) {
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

	it("answers null for a club of no league and before the career", () => {
		const game = careerCore();
		expect(game.query("career.clubFans", { team: seed1 })).toBeNull();
		game.restore(created);
		expect(game.query("career.clubFans", { team: "nobody" })).toBeNull();
	});
});

describe("why the fans of a club moved", () => {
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
