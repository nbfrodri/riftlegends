import { beforeEach, describe, expect, it } from "vitest";
import { leagueFinances } from "../content/league-finances";
import { careerCore } from "./career.fixtures";
import {
	careerOf,
	change,
	limitsOf,
	type MarketGame,
	marketCareer,
	marketOf,
	onDay,
	sign,
	spend,
} from "./market.fixtures";
import { seasonWindows } from "./market-calendar";
import { clubOverview, overviewOf } from "./market-views.fixtures";
import { staffMarket } from "./staff-market.fixtures";

// Plan 17, market screen, Q3 (#1881): the market's header.

let game: MarketGame;
beforeEach(() => {
	game = marketCareer({ free: true });
});
const leagueOfUser = () => {
	const { season, career } = marketOf(game);
	const league = season.graph.teams.get(career.team)?.competition;
	if (!league) throw new Error("no league");
	return league;
};

describe("the window", () => {
	it("is open until its last day, which counts", () => {
		const [offseason] = seasonWindows(marketOf(game).season);
		const closes = offseason?.closeDay ?? 0;
		expect(clubOverview(game).window).toEqual({ status: "open", closes });
		onDay(game, closes);
		expect(clubOverview(game).window).toEqual({ status: "open", closes });
		onDay(game, closes + 1);
		expect(clubOverview(game).window).toMatchObject({ status: "closed" });
	});

	it("says when the next one opens, the new year's after the last", () => {
		const { season } = marketOf(game);
		const windows = seasonWindows(season);
		for (const [i, { closeDay }] of windows.entries()) {
			onDay(game, closeDay + 1);
			const [next] = seasonWindows({ ...season, year: season.year + 1 });
			expect(clubOverview(game).window).toEqual({
				status: "closed",
				opens: windows[i + 1]?.openDay ?? (next?.openDay ?? 0) + 365,
			});
		}
	});
});

describe("the limits", () => {
	it("are the ones the commands apply", () => {
		const { cap } = clubOverview(game).limits.wageLimit;
		const { limits } = clubOverview(game);
		const left = limitsOf(game, "forge");
		const rules = leagueFinances(leagueOfUser());
		expect(limits).toEqual({
			transfers: left.transfers,
			wages: left.wages,
			leagueWages: left.leagueWages ?? null,
			roster: {
				players: 6,
				min: rules.minRosterSize,
				max: rules.maxRosterSize,
			},
			minimumSalary: rules.minimumSalary,
			reserved: { transfers: 0, wages: 0, players: 0 },
			wageLimit: { by: "board", cap, left: left.wages },
		});
	});

	it("go below zero when the wages are over the cap", () => {
		spend(game, "forge", clubOverview(game).limits.wages + 5);
		expect(clubOverview(game).limits.wages).toBe(-5);
	});

	it("tell the signed from what an offer without an answer holds", () => {
		const before = clubOverview(game).limits;
		const salary = 500_000;
		game.send("market.offer", {
			player: "shoal-sub",
			fee: 0,
			salary,
			years: 1,
		});
		expect(clubOverview(game).limits).toMatchObject({
			wages: before.wages - salary,
			roster: { players: before.roster.players },
			reserved: { transfers: 0, wages: salary, players: 1 },
			wageLimit: { cap: before.wageLimit.cap, left: before.wages - salary },
		});
	});

	it("leave out a contract that ended", () => {
		sign(game, "forge-sub", { untilSeason: 2025 });
		expect(clubOverview(game).limits.roster.players).toBe(5);
	});
});

it("counts the posts of the staff and the empty ones", () => {
	expect(clubOverview(staffMarket()).posts).toEqual({ filled: 3, total: 11 });
	expect(clubOverview(game).posts).toEqual({ filled: 0, total: 11 });
});

it("has no club to show before the career or after a sacking", () => {
	expect(overviewOf(careerCore())).toBeNull();
	change(game, { sacked: { season: 2026, reason: "trust" as never } });
	expect(careerOf(game).sacked).not.toBeNull();
	expect(overviewOf(game)).toBeNull();
});
