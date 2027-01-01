import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { leagueRange, settledCriteria } from "./rank-range";
import { computeStandings } from "./standings";
import { pairSwissRound, type SwissResult, swissStandings } from "./swiss";
import { swissRange } from "./swiss-range";
import type { Criterion, SeriesResult } from "./tiebreak";

// The places a team can still end at (#2232), against every way the rest of a
// small league can go.

type Fixture = { a: string; b: string; bestOf: number };

const IDS = ["A", "B", "C", "D", "E", "F"];
const CRITERIA: Record<string, Criterion[]> = {
	LCK: ["seriesWins", "gameDiff", "headToHead", "tiebreakerSeries"],
	LEC: [
		"seriesWins",
		"headToHead",
		"priorSplitRank",
		"strengthOfVictory",
		"victoryTime",
		"tiebreakerSeries",
		"draw",
	],
};

const scoresOf = ({ a, b, bestOf }: Fixture): SeriesResult[] => {
	const wins = (bestOf + 1) / 2;
	return Array.from({ length: wins }, (_, lost) => [
		{ a, b, winsA: wins, winsB: lost },
		{ a, b, winsA: lost, winsB: wins },
	]).flat();
};

const everyWay = (fixtures: readonly Fixture[]): SeriesResult[][] =>
	fixtures.reduce<SeriesResult[][]>(
		(ways, fixture) =>
			ways.flatMap((way) =>
				scoresOf(fixture).map((result) => [...way, result]),
			),
		[[]],
	);

const tableOf =
	(teams: readonly string[], criteria: readonly Criterion[]) =>
	(results: readonly SeriesResult[]) =>
		computeStandings({
			teams,
			opponents: IDS.filter((id) => !teams.includes(id)),
			results,
			criteria,
			cuts: [],
			rootSeed: 1,
			scope: { competition: 0, stage: 0, season: 0 },
		}).rows;

/** The places `team` can end at, those of an undecided tie included. */
function placesByForce(
	team: string,
	table: ReturnType<typeof tableOf>,
	results: readonly SeriesResult[],
	fixtures: readonly Fixture[],
) {
	const places = everyWay(fixtures).flatMap((way) => {
		const rows = table([...results, ...way]);
		const own = rows.find((row) => row.team === team);
		if (!own) throw new Error(team);
		const { criterion, tied } = own.explanation;
		return criterion === "draw"
			? rows.filter((row) => tied.includes(row.team)).map(({ rank }) => rank)
			: [own.rank];
	});
	places.sort((x, y) => x - y);
	return { best: places[0], worst: places.at(-1) };
}

/** A round robin of `size` teams with up to `left` of its series to play. */
const league = (left: number, bestOf: 1 | 3) =>
	fc
		.record({
			size: fc.integer({ min: 3, max: 6 }),
			order: fc.array(fc.nat(), { minLength: 15, maxLength: 15 }),
			scores: fc.array(fc.nat({ max: 3 }), { minLength: 15, maxLength: 15 }),
			left: fc.integer({ min: 0, max: left }),
			criteria: fc.constantFrom(...Object.values(CRITERIA)),
		})
		.map(({ size, order, scores, left, criteria }) => {
			const teams = IDS.slice(0, size);
			const fixtures = teams
				.flatMap((a, i) => teams.slice(i + 1).map((b) => ({ a, b, bestOf })))
				.map((fixture, i) => ({ fixture, at: order[i] ?? 0 }))
				.sort((x, y) => x.at - y.at)
				.map(({ fixture }) => fixture);
			const results = fixtures.slice(left).map((fixture, i) => {
				const ways = scoresOf(fixture);
				return ways[(scores[i] ?? 0) % ways.length] as SeriesResult;
			});
			return { teams, results, fixtures: fixtures.slice(0, left), criteria };
		});

describe("leagueRange", () => {
	it("is what every way of a last matchday gives, ties and all", () =>
		fc.assert(
			fc.property(league(4, 3), ({ teams, results, fixtures, criteria }) => {
				const table = tableOf(teams, settledCriteria(criteria));
				for (const team of teams)
					expect(
						leagueRange(team, { teams, results, fixtures, table }),
					).toEqual(placesByForce(team, table, results, fixtures));
			}),
			{ numRuns: 60 },
		));

	it("counts a tie on wins as undecided while much is left, and no more", () =>
		fc.assert(
			fc.property(league(9, 1), ({ teams, results, fixtures }) => {
				// More ways than it tries one by one.
				const table = tableOf(teams, ["seriesWins"]);
				for (const team of teams)
					expect(
						leagueRange(team, { teams, results, fixtures, table }, 0),
					).toEqual(placesByForce(team, table, results, fixtures));
			}),
			{ numRuns: 25 },
		));

	it("counts the series against the teams of another table", () =>
		fc.assert(
			fc.property(
				fc.array(fc.nat({ max: 2 }), { minLength: 9, maxLength: 9 }),
				(played) => {
					const teams = IDS.slice(0, 3);
					const all = teams.flatMap((a) =>
						IDS.slice(3).map((b) => ({ a, b, bestOf: 1 })),
					);
					const fixtures = all.filter((_, i) => played[i] === 0);
					const results = all.flatMap((fixture, i) =>
						played[i] ? [scoresOf(fixture)[played[i] - 1] as SeriesResult] : [],
					);
					const table = tableOf(teams, ["seriesWins"]);
					for (const team of teams)
						expect(
							leagueRange(team, { teams, results, fixtures, table }, 0),
						).toEqual(placesByForce(team, table, results, fixtures));
				},
			),
			{ numRuns: 40 },
		));

	it("knows that rivals who still meet cannot both win", () => {
		// A has 2 wins and nothing left. B and C have 1 and only meet each other:
		// one of them reaches 2, so A ends second at worst, never third.
		const won = (a: string, b: string) => ({ a, b, winsA: 1, winsB: 0 });
		const teams = ["A", "B", "C", "D"];
		const results = [
			won("A", "B"),
			won("A", "D"),
			won("B", "D"),
			won("C", "D"),
		];
		const input = {
			teams,
			results,
			fixtures: [{ a: "B", b: "C", bestOf: 1 }],
			table: tableOf(teams, ["seriesWins"]),
		};
		expect(leagueRange("A", input, 0)).toEqual({ best: 1, worst: 2 });
		expect(leagueRange("D", input, 0)).toEqual({ best: 4, worst: 4 });
	});

	it("takes every rival as able from twelve on, which costs nothing", () => {
		// The first team has the only win. Nine rivals meet in a circle, so only
		// they can reach it; the others have nothing left.
		const range = (size: number) => {
			const [own = "", ...rivals] = Array.from(
				{ length: size },
				(_, i) => `${i}`,
			);
			const circle = rivals.slice(0, 9);
			return leagueRange(own, {
				teams: [own, ...rivals],
				results: [{ a: own, b: rivals[0] ?? "", winsA: 1, winsB: 0 }],
				fixtures: circle.map((a, i) => ({
					a,
					b: circle[(i + 1) % 9] ?? "",
					bestOf: 1,
				})),
				table: () => [],
			});
		};
		expect(range(12)).toEqual({ best: 1, worst: 10 });
		expect(range(13)).toEqual({ best: 1, worst: 13 });
	});
});

describe("settledCriteria", () => {
	it("stops at the first one that the wins and games do not decide", () => {
		expect(settledCriteria(CRITERIA.LEC as Criterion[])).toEqual([
			"seriesWins",
			"headToHead",
			"priorSplitRank",
			"strengthOfVictory",
		]);
		expect(settledCriteria(["seriesWins", "draw"])).toEqual(["seriesWins"]);
	});
});

describe("swissRange", () => {
	const RULES = [
		{ size: 8, wins: 3, losses: 3, totalRounds: 5 },
		{ size: 8, wins: 3, losses: 3, totalRounds: 3 },
		{ size: 16, wins: 3, losses: 3, totalRounds: 5 },
	];

	it("holds the final place of every team, from every moment", () =>
		fc.assert(
			fc.property(
				fc.constantFrom(...RULES),
				fc.nat({ max: 1000 }),
				fc.array(fc.boolean(), { minLength: 40, maxLength: 40 }),
				fc.boolean(),
				fc.nat(),
				({ size, totalRounds, wins, losses }, seed, coins, byLosses, who) => {
					const rules = { wins, losses, totalRounds };
					const teams = Array.from({ length: size }, (_, i) => ({
						id: `t${i}`,
					}));
					const rounds: SwissResult[][] = [];
					const team = `t${who % size}`;
					const seen: { best: number; worst: number }[] = [];
					let coin = 0;
					for (let round = 1; round <= totalRounds; round++) {
						const paired = pairSwissRound(
							teams,
							rounds,
							{
								wins,
								losses,
								maxRounds: totalRounds,
								bestOf: 1,
								decisiveBestOf: 1,
								avoid: ["rematch"],
							},
							seed,
							{ competition: 0, stage: 0, season: 0 },
						);
						if (!paired) break;
						const results: SwissResult[] = [];
						rounds.push(results);
						paired.pairings.forEach(({ a, b }, i) => {
							const records = swissStandings(teams, rounds, rules);
							const pending = paired.pairings.slice(i);
							seen.push(
								swissRange(team, {
									records,
									pending,
									roundsLeft: totalRounds - round,
									rules,
									byLosses,
								}),
							);
							results.push(
								coins[coin++ % coins.length]
									? { winner: a, loser: b }
									: { winner: b, loser: a },
							);
						});
					}
					const final = swissStandings(teams, rounds, rules);
					const own = final.find(({ id }) => id === team);
					if (!own) throw new Error(team);
					const above = final.filter(
						(row) =>
							row.wins > own.wins ||
							(byLosses && row.wins === own.wins && row.losses < own.losses),
					).length;
					const level = final.filter(
						(row) =>
							row.wins === own.wins && (!byLosses || row.losses === own.losses),
					).length;
					for (const range of seen) {
						expect(range.best).toBeLessThanOrEqual(above + 1);
						expect(range.worst).toBeGreaterThanOrEqual(above + level);
					}
					expect(seen.at(-1)).not.toEqual({ best: 1, worst: size });
				},
			),
			{ numRuns: 40 },
		));

	it("puts three wins among the first eight of sixteen, and three losses out", () => {
		const records = [
			[3, 0, 2],
			[2, 1, 6],
			[1, 2, 6],
			[0, 3, 2],
		].flatMap(([wins = 0, losses = 0, count = 0]) =>
			Array.from({ length: count }, (_, i) => ({
				id: `${wins}-${losses}-${i}`,
				wins,
				losses,
				status: "active" as const,
			})),
		);
		const input = {
			records,
			pending: [],
			roundsLeft: 2,
			rules: { wins: 3, losses: 3 },
			byLosses: true,
		};
		expect(swissRange("3-0-0", input)).toEqual({ best: 1, worst: 2 });
		expect(swissRange("0-3-0", input)).toEqual({ best: 15, worst: 16 });
		expect(swissRange("2-1-0", input)).toEqual({ best: 3, worst: 11 });
	});
});
