import {
	type CareerFinances,
	careerFinances,
	savedMarket,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import {
	careerOf,
	change,
	type MarketGame,
	marketCareer,
} from "./market.fixtures";
import { readMarket } from "./market-deals";

// Plan 30, U1 (#1622): what the Finances screen and Inicio read of the user's
// club, with the same rule that limits its offers.

const view = (game: MarketGame): CareerFinances =>
	careerFinances.parse(game.query("career.finances", {}));

/** An offer nobody has answered yet, which holds its money (D3). */
const waiting = (terms: { fee: number; salary: number }) =>
	readMarket(
		savedMarket.parse({
			negotiations: [
				{
					offerId: "market-2026-1-forge-shoal-sub",
					from: "forge",
					to: "shoal",
					player: "shoal-sub",
					kind: "transfer",
					round: 1,
					years: 2,
					season: 2026,
					window: 1,
					status: "received",
					...terms,
				},
			],
			unsettled: [],
			joined: {},
		}),
	);

describe("what is left of the two limits", () => {
	it("is the whole budget and the cap without the wages when nothing moved", () => {
		const { transferBudget, wageCap, wages, ...now } = view(marketCareer());
		expect(now.moved).toEqual({ sale: 0, transfer: 0, buyout: 0, release: 0 });
		expect(now.reserved).toEqual({ transfers: 0, wages: 0 });
		expect(now.left).toEqual({
			transfers: transferBudget.value,
			wages: wageCap.value - wages.value,
		});
	});

	it("follows the season's moves by kind: only a sale brings money in", () => {
		const game = marketCareer();
		const before = view(game);
		const { finances } = careerOf(game);
		const club = finances?.clubs.get("forge");
		if (!finances || !club) throw new Error("no budget");
		const moves = [
			{ kind: "transfer", amount: 700 },
			{ kind: "transfer", amount: 50 },
			{ kind: "buyout", amount: 200 },
			{ kind: "release", amount: 30 },
			{ kind: "sale", amount: 500 },
		] as const;
		change(game, {
			finances: {
				...finances,
				clubs: new Map(finances.clubs).set("forge", { ...club, moves }),
			},
		});
		const after = view(game);
		expect(after.moved).toEqual({
			sale: 500,
			transfer: 750,
			buyout: 200,
			release: 30,
		});
		expect(after.left).toEqual({
			transfers: before.left.transfers - 480,
			wages: before.left.wages,
		});
	});

	it("takes out what unanswered offers hold", () => {
		const game = marketCareer();
		const before = view(game);
		change(game, { market: waiting({ fee: 1000, salary: 30_000 }) });
		const after = view(game);
		expect(after.reserved).toEqual({ transfers: 1000, wages: 30_000 });
		expect(after.left).toEqual({
			transfers: before.left.transfers - 1000,
			wages: before.left.wages - 30_000,
		});
		expect(after.wages).toEqual(before.wages);
	});

	it("goes below zero when the signed wages are over the cap (P6)", () => {
		const game = marketCareer();
		const { wageCap } = view(game);
		change(game, {
			contracts: careerOf(game).contracts.map((contract) =>
				"player" in contract && contract.player === "forge-mid"
					? { ...contract, salary: wageCap.value + 1 }
					: contract,
			),
		});
		const { left, wages } = view(game);
		expect(left.wages).toBe(wageCap.value - wages.value);
		expect(left.wages).toBeLessThan(0);
	});
});

it("has no cap of the league in one without it (P2)", () => {
	expect(view(marketCareer()).leagueCap).toBeNull();
});

describe("the contracts behind the wages", () => {
	it("are those in force of the club, as they were signed", () => {
		const game = marketCareer();
		const { contracts } = careerOf(game);
		change(game, {
			contracts: contracts.map((contract) =>
				"player" in contract && contract.player === "forge-top"
					? { ...contract, untilSeason: 2025 }
					: contract,
			),
		});
		const now = view(game);
		const players = now.contracts.flatMap((contract) =>
			"player" in contract ? [contract.player] : [],
		);
		expect(players).toContain("forge-mid");
		expect(players).not.toContain("forge-top");
		expect(players).not.toContain("shoal-mid");
		expect(now.contracts.reduce((sum, { salary }) => sum + salary, 0)).toBe(
			now.wages.value,
		);
	});
});
