import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { stageKey } from "../competition/stage-model";
import { leagueFinances } from "../content/league-finances";
import { openFinances, type SeasonFinances } from "../finance/season-finances";
import { fromInt } from "../math/fixed";
import { abs, idiv } from "../math/int";
import { careerCore } from "./career.fixtures";
import { movedFans } from "./club-fans";
import type { BoardSeason } from "./objectives";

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

/**
 * `season` as it ends with the teams of every stage in this `order`, or in the
 * one of `elsewhere` out of the league.
 */
function closedWith(
	order: readonly string[],
	elsewhere: readonly string[] = order,
): BoardSeason {
	const rowsOf = (teams: readonly string[]) =>
		teams.map((team, index) => ({ team, rank: index + 1 }));
	return {
		...season,
		stages: new Map(
			season.formats.flatMap(({ id: competition, stages }) =>
				stages.map(({ id: stage }) => [
					stageKey({ competition, stage }),
					{
						done: true,
						standings: {
							rows: rowsOf(competition === LEAGUE ? order : elsewhere),
						},
					},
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

	it("counts the league won and its lost final, and no squad nobody told of", () => {
		const moved = movedFans(closedWith(bySeed), finances);
		const [first = 0] = tariffs;
		// 3 points for the title and half of them for the final, 0.3 each.
		const parts = (team: string) => moved.get(team)?.fans.parts;
		expect(parts(firstClub)).toMatchObject({ result: 0, squad: 0 });
		expect(parts(firstClub)?.titles).toBe((first * 9) / 1000);
		expect(parts(secondClub)?.titles).toBe((first * 45) / 10_000);
		for (const team of bySeed.slice(2)) expect(parts(team)?.titles).toBe(0);
	});

	it("a squad better known than the league's mean wins fans over the rest (#2017)", () => {
		const parts = (squads?: Parameters<typeof movedFans>[2]) => {
			const moved = movedFans(closedWith(bySeed), finances, squads);
			return bySeed.map((team) => moved.get(team)?.fans.parts.squad);
		};
		const [first = 0] = tariffs;
		const others = bySeed.length - 1;
		// 0.05 of the first club's fans for each point over the mean.
		const [own = 0, ...rest] = parts(
			new Map([[firstClub, fromInt(bySeed.length)]]),
		);
		expect(own).toBe((first * others * 5) / 10_000);
		for (const squad of rest) expect(squad).toBe(0 - (first * 5) / 10_000);
		// Everyone as well known is as if nobody were.
		const same = new Map(bySeed.map((team) => [team, fromInt(12)]));
		expect(parts(same)).toEqual(parts());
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

	it("A9: a champion with 140 % of what the first opens with keeps them, winning only its league (#2059)", () => {
		const [first = 0] = tariffs;
		const extra = idiv(first * 4, 10);
		const each = idiv(extra, bySeed.length - 1);
		const amounts = new Map(
			bySeed.map((team, index) => [
				team,
				index ? (tariffs[index] ?? 0) - each : first + extra,
			]),
		);
		const clubs = new Map(
			[...finances.clubs].map(([team, club]) => {
				const { budget } = club;
				const { income } = budget;
				const parts = { ...income.parts, fans: amounts.get(team) ?? 0 };
				return [
					team,
					{ ...club, budget: { ...budget, income: { ...income, parts } } },
				];
			}),
		);
		const amountAfter = (order: readonly string[]) =>
			movedFans(closedWith(order, fromLast), { ...finances, clubs }).get(
				firstClub,
			)?.amount;
		expect(amountAfter(bySeed)).toBe(first + extra);
		// Without the title, it does lose some.
		const second = [secondClub, firstClub, ...bySeed.slice(2)];
		expect(amountAfter(second)).toBeLessThan(first + extra);
	});

	it("A9: no champion loses fans, whatever the seasons and the squads (#2059)", async () => {
		const anySeason = fc.record({
			order: fc.shuffledSubarray(bySeed, { minLength: bySeed.length }),
			known: fc.array(fc.nat(40), {
				minLength: bySeed.length,
				maxLength: bySeed.length,
			}),
		});
		await fc.assert(
			fc.property(
				fc.array(anySeason, { minLength: 1, maxLength: 12 }),
				(seasons) => {
					let before = finances;
					for (const { order, known } of seasons) {
						const squads = new Map(
							bySeed.map((team, index) => [team, fromInt(known[index] ?? 0)]),
						);
						const moved = movedFans(closedWith(order), before, squads);
						const [champion = ""] = order;
						const own = moved.get(champion);
						expect(own?.amount).toBeGreaterThanOrEqual(
							before.clubs.get(champion)?.budget.income.parts.fans ??
								Number.NaN,
						);
						expect(sum([...moved.values()].map(({ amount }) => amount))).toBe(
							sum(tariffs),
						);
						for (const { fans } of moved.values())
							expect(abs(fans.place - fans.previousPlace)).toBeLessThanOrEqual(
								2,
							);
						before = after(moved, before);
					}
				},
			),
		);
	});

	it("A8: a league nobody finished says nothing", () => {
		expect(movedFans({ ...season, stages: new Map() }, finances).size).toBe(0);
	});
});
