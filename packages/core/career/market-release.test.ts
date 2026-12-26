import type { PlayerContract } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
	actAs,
	careerOf,
	change,
	contractIn,
	limitsOf,
	type MarketGame,
	marketCareer,
	negotiationOf,
	offerBy,
	onDay,
	sign,
	teamOf,
} from "./market.fixtures";
import { seasonWindows } from "./market-calendar";
import { releaseFrom } from "./market-release";
import { negotiationsOf, playerRow } from "./market-views.fixtures";
import { closeWindows, known } from "./staff-market.fixtures";

// Plan 17, market screen, K4 and K5 (#1883): a club ends a player's contract
// before its time.

type Id = PlayerContract["player"];
const SUB = "forge-sub" as Id;
const refused = (code: string, params = {}) => ({
	ok: false,
	error: { code, params },
});
const release = (game: MarketGame, player: string) =>
	game.attempt("contract.release", { player });

describe("contract.release (K4)", () => {
	it("costs this season's wage, frees it and leaves him without a club", () => {
		const game = marketCareer();
		const { salary = 0 } = contractIn(game, SUB) ?? {};
		expect(salary).toBeGreaterThan(0);
		const before = limitsOf(game, "forge");
		const facts = game.send("contract.release", { player: SUB });
		known(facts);
		expect(facts).toMatchObject([
			{ type: "contract.released", player: SUB, team: "forge" },
			{
				type: "finance.moved",
				team: "forge",
				kind: "release",
				amount: salary,
				player: SUB,
			},
		]);
		const after = limitsOf(game, "forge");
		expect(after.transfers).toBe(before.transfers - salary);
		expect(after.wages).toBe(before.wages + salary);
		expect(after.rosterSpots).toBe(before.rosterSpots + 1);
		expect(teamOf(game, SUB)).toBeNull();
		expect(contractIn(game, SUB)).toBeUndefined();
		expect(playerRow(game, SUB)).toMatchObject({
			status: "free",
			contract: null,
		});
	});

	it("only inside a window, whose last day counts", () => {
		const game = marketCareer();
		const start = game.session();
		closeWindows(game);
		expect(release(game, SUB)).toEqual(refused("window-closed"));
		game.restore(start);
		const { season } = careerOf(game).season;
		if (!season) throw new Error("no season");
		onDay(game, seasonWindows(season)[0]?.closeDay ?? 0);
		expect(release(game, SUB)).toMatchObject({ ok: true });
	});

	it("not without the money", () => {
		const game = marketCareer();
		const { transfers } = limitsOf(game, "forge");
		sign(game, SUB, { salary: transfers + 3 });
		expect(release(game, SUB)).toEqual(refused("over-budget", { by: 3 }));
		sign(game, SUB, { salary: transfers });
		expect(release(game, SUB)).toMatchObject({ ok: true });
	});

	it("not below the league's minimum roster", () => {
		const game = marketCareer();
		release(game, SUB);
		expect(release(game, "forge-top")).toEqual(
			refused("roster-minimum", { by: 1, team: "forge" }),
		);
	});

	it("nor the only one of his position, with enough players left", () => {
		const game = marketCareer();
		expect(release(game, "forge-mid")).toEqual(
			refused("roster-minimum", { role: "mid", team: "forge" }),
		);
	});

	it("not counting on who leaves by a clause already paid", () => {
		const game = marketCareer();
		sign(game, "forge-top", { buyout: 2_000 });
		offerBy(game, {
			from: "shoal",
			player: "forge-top" as Id,
			fee: 2_000,
			salary: 20_000,
			years: 2,
		});
		expect(negotiationOf(game, "forge-top", "shoal")?.status).toBe("received");
		// Four stay for sure: not even with another top could they play.
		expect(release(game, SUB)).toEqual(
			refused("roster-minimum", { by: 1, team: "forge" }),
		);
	});

	it("not with the money an unanswered offer holds", () => {
		const game = marketCareer();
		const fee = 1_000;
		const offer = { from: "shoal", player: SUB, fee, salary: 20_000, years: 2 };
		offerBy(game, offer);
		expect(negotiationOf(game, SUB, "shoal")?.status).toBe("received");
		const { transfers } = limitsOf(game, "shoal");
		const player = "shoal-sub" as Id;
		sign(game, player, { salary: transfers + fee });
		const letGo = () => actAs(game, releaseFrom, { team: "shoal", player });
		expect(letGo).toThrow(
			JSON.stringify({ code: "over-budget", params: { by: fee } }),
		);
		sign(game, player, { salary: transfers });
		expect(letGo).not.toThrow();
	});

	it("only one's own players", () => {
		const game = marketCareer({ free: true });
		for (const player of ["shoal-top", "shoal-sub", "nobody"])
			expect(release(game, player)).toEqual(refused("wrong-action"));
	});

	it("is free once the contract is over", () => {
		const game = marketCareer();
		sign(game, SUB, { untilSeason: 2025 });
		expect(
			game.send("contract.release", { player: SUB }).map(({ type }) => type),
		).toEqual(["contract.released"]);
	});
});

describe("whoever is released", () => {
	it("is no longer for sale nor unsettled", () => {
		const game = marketCareer();
		change(game, { market: { ...careerOf(game).market, unsettled: [SUB] } });
		game.send("market.setListed", { player: SUB, listed: true });
		game.send("contract.release", { player: SUB });
		expect(careerOf(game).market).toMatchObject({ listed: [], unsettled: [] });
	});

	it("ends what others offered his club for him", () => {
		const game = marketCareer();
		offerBy(game, {
			from: "shoal",
			player: SUB,
			fee: 1_000,
			salary: 20_000,
			years: 2,
		});
		const facts = game.send("contract.release", { player: SUB });
		expect(facts).toContainEqual(
			expect.objectContaining({
				type: "market.offerAnswered",
				answer: "expired",
			}),
		);
		expect(negotiationOf(game, SUB, "shoal")).toBeUndefined();
	});

	it("leaves his renewal closed, with its rounds spent", () => {
		const game = marketCareer();
		const low = { player: SUB, fee: 0, salary: 20_000, years: 3 };
		game.send("market.offer", low);
		expect(negotiationsOf(game)[0]?.status).toBe("your-turn");
		game.send("contract.release", { player: SUB });
		expect(negotiationsOf(game)[0]).toMatchObject({
			status: "closed",
			asks: null,
		});
		game.send("market.offer", low);
		expect(negotiationOf(game, SUB)).toMatchObject({ kind: "sign", round: 2 });
	});

	it("cannot be so to dodge a clause already paid (N2)", () => {
		const game = marketCareer();
		sign(game, SUB, { buyout: 2_000 });
		offerBy(game, {
			from: "shoal",
			player: SUB,
			fee: 2_000,
			salary: 20_000,
			years: 2,
		});
		expect(negotiationOf(game, SUB, "shoal")?.kind).toBe("buyout");
		expect(release(game, SUB)).toEqual(refused("wrong-action"));
	});
});

it("K5: any club releases by the same rules, and pays only what it has", async () => {
	const game = marketCareer();
	const start = game.session();
	await fc.assert(
		fc.property(
			fc.constantFrom("forge", "shoal", "breakwater", "sunspoke"),
			fc.constantFrom("top", "sub", "mid"),
			fc.integer({ min: 20_000, max: 6_000_000 }),
			(team, role, salary) => {
				game.restore(start);
				const player = `${team}-${role}` as Id;
				sign(game, player, { salary });
				const before = limitsOf(game, team);
				const allowed = role !== "mid" && salary <= before.transfers;
				const session = game.session();
				const act = () => actAs(game, releaseFrom, { team, player });
				if (!allowed) {
					expect(act).toThrow(
						role === "mid" ? "roster-minimum" : "over-budget",
					);
					expect(game.session()).toEqual(session);
					return;
				}
				act();
				expect(limitsOf(game, team)).toEqual({
					...before,
					transfers: before.transfers - salary,
					wages: before.wages + salary,
					rosterSpots: before.rosterSpots + 1,
					...(before.leagueWages !== undefined && {
						leagueWages: before.leagueWages + salary,
					}),
				});
				expect(teamOf(game, player)).toBeNull();
			},
		),
		{ numRuns: 40 },
	);
});
