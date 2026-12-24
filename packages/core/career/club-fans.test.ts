import { describe, expect, it } from "vitest";
import { stageKey } from "../competition/stage-model";
import { leagueFinances } from "../content/league-finances";
import { openFinances, type SeasonFinances } from "../finance/season-finances";
import { careerCore } from "./career.fixtures";
import { movedFans } from "./club-fans";
import type { BoardSeason } from "./objectives";
import { climb } from "./prestige";

// Plan 30, fans and prestige (#2014): what the fans read of the season that
// closes, and how a club's place among its league follows them.

const LEAGUE = "rift-league";
const tariffs = leagueFinances(LEAGUE).bySeed.map(({ fans }) => fans);

function opened() {
	const game = careerCore();
	game.send("career.create", { team: "forge", content: "fictional", seed: 7 });
	const { career } = game.session().state;
	const season = career?.season.season;
	if (!career?.finances || !season) throw new Error("no career");
	return { season, finances: career.finances };
}
const { season, finances } = opened();
const bySeed = [...season.graph.teams.values()]
	.sort((a, b) => a.rank - b.rank)
	.map(({ id }) => id);
const [firstClub = "", secondClub = ""] = bySeed;

const fromLast = [...bySeed].reverse();

/** `season` as it ends with the teams of every stage in this `order`. */
function closedWith(order: readonly string[]): BoardSeason {
	const rows = order.map((team, index) => ({ team, rank: index + 1 }));
	return {
		...season,
		stages: new Map(
			season.formats.flatMap(({ id: competition, stages }) =>
				stages.map(({ id: stage }) => [
					stageKey({ competition, stage }),
					{ done: true, standings: { rows } },
				]),
			),
		),
	} as unknown as BoardSeason;
}

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

/** The money of the next season, as its boards would open it. */
const after = (
	moved: ReturnType<typeof movedFans>,
	before: SeasonFinances,
): SeasonFinances =>
	openFinances({
		season: before.season + 1,
		clubs: [...before.clubs].map(([team, { budget }]) => {
			const own = moved.get(team);
			const { income } = budget;
			const parts = { ...income.parts, fans: own?.amount ?? 0 };
			return {
				...budget,
				team: team as never,
				income: { ...income, parts },
				...(own && { fans: own.fans }),
			};
		}),
	});

describe("the fans after a season (#2014)", () => {
	it("starts from the tariff of each seed and keeps the league's total", () => {
		const moved = movedFans(closedWith(fromLast), finances);
		expect([...moved.keys()].sort()).toEqual([...bySeed].sort());
		expect(sum([...moved.values()].map(({ amount }) => amount))).toBe(
			sum(tariffs),
		);
		bySeed.forEach((team, index) => {
			const { amount = 0, fans } = moved.get(team) ?? {};
			expect(sum(Object.values(fans?.parts ?? {}))).toBe(
				amount - (tariffs[index] ?? 0),
			);
			expect(fans?.previousPlace).toBe(index + 1);
		});
	});

	it("counts the league won and its lost final, and no squad yet", () => {
		const moved = movedFans(closedWith(bySeed), finances);
		const [first = 0] = tariffs;
		// 3 points for the title and half of them for the final, 0.3 each.
		const parts = (team: string) => moved.get(team)?.fans.parts;
		expect(parts(firstClub)).toMatchObject({ result: 0, squad: 0 });
		expect(parts(firstClub)?.titles).toBe((first * 9) / 1000);
		expect(parts(secondClub)?.titles).toBe((first * 45) / 10_000);
		for (const team of bySeed.slice(2)) expect(parts(team)?.titles).toBe(0);
	});

	it("goes on year after year from where each club was", () => {
		let before = finances;
		for (let year = 0; year < 12; year++) {
			// The last seed always wins and the first is always last.
			const moved = movedFans(closedWith(fromLast), before);
			const next = after(moved, before);
			expect(
				sum(
					[...next.clubs.values()].map(
						({ budget }) => budget.income.parts.fans,
					),
				),
			).toBe(sum(tariffs));
			for (const [team, { fans }] of moved)
				expect(fans.previousPlace).toBe(
					before.clubs.get(team)?.budget.fans?.place ??
						bySeed.indexOf(team) + 1,
				);
			before = next;
		}
		expect(before.clubs.get(bySeed.at(-1) ?? "")?.budget.fans?.place).toBe(1);
		expect(before.clubs.get(firstClub)?.budget.fans?.place).toBe(bySeed.length);
	});

	it("A8: a league nobody finished says nothing", () => {
		expect(movedFans({ ...season, stages: new Map() }, finances).size).toBe(0);
	});
});

describe("the place of a club by its fans (P1, P2)", () => {
	const places = (order: string, fans: Record<string, number>) =>
		climb(
			[...order].map((team, index) => ({
				team,
				fans: fans[team] ?? 0,
				seed: index,
			})),
		).join("");

	it("P1: a club that passes four gets there in two years, two at a time", () => {
		const fans = { a: 50, b: 40, c: 30, d: 20, e: 60 };
		const once = places("abcde", fans);
		expect(once).toBe("abecd");
		expect(places(once, fans)).toBe("eabcd");
	});

	it("P2: with the same fans the seed decides", () => {
		const row = (team: string, seed: number) => ({ team, seed, fans: 7 });
		expect(climb([row("b", 2), row("a", 1), row("c", 3)])).toEqual([
			"a",
			"b",
			"c",
		]);
	});
});
