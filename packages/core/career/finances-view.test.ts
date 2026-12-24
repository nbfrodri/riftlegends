import {
	type CareerFinances,
	careerFinances,
	savedMarket,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { careerCore } from "./career.fixtures";
import {
	careerOf,
	change,
	limitsOf,
	type MarketGame,
	marketCareer,
	marketOf,
} from "./market.fixtures";
import { readMarket } from "./market-deals";

// Plan 30, U1 (#1622): what the Finances screen and Inicio read of the user's
// club, with the same rule that limits its offers.

const view = (game: MarketGame): CareerFinances =>
	careerFinances.parse(game.query("career.finances", {}));

/** An offer nobody has answered yet, which holds its money (D3). */
const waiting = (
	terms: { fee: number; salary: number },
	deal: { from: string; to: string; player: string } = {
		from: "forge",
		to: "shoal",
		player: "shoal-sub",
	},
) =>
	readMarket(
		savedMarket.parse({
			negotiations: [
				{
					offerId: `market-2026-1-${deal.from}-${deal.player}`,
					...deal,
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

it("has no cap of the league in one without it, so the board's counts (P2)", () => {
	const { leagueCap, wageCap, left, wageLimit } = view(marketCareer());
	expect(leagueCap).toBeNull();
	expect(wageLimit).toEqual({
		by: "board",
		cap: wageCap.value,
		left: left.wages,
	});
});

// A real career, whose content takes seconds to load on a busy machine.
describe("in a league with a cap of its own (P2)", { timeout: 60_000 }, () => {
	it("an unanswered offer holds its wage from both caps, and the lower counts", () => {
		const game = careerCore();
		game.send("career.create", { team: "T1", seed: 7 });
		const before = view(game);
		const { content } = marketOf(game).season.content;
		const target = content.players.find(({ team }) => team === "Gen.G");
		if (!target?.team) throw new Error("nobody to buy");
		change(game, {
			market: waiting(
				{ fee: 1000, salary: 30_000 },
				{ from: "T1", to: target.team, player: target.id },
			),
		});
		const { leagueCap, wageCap, wages, left, wageLimit } = view(game);
		expect(leagueCap?.left).toBe(
			(leagueCap?.value ?? 0) - wages.value - 30_000,
		);
		expect(leagueCap?.left).toBe(limitsOf(game, "T1").leagueWages);
		expect(leagueCap?.left).toBe((before.leagueCap?.left ?? 0) - 30_000);
		expect(leagueCap?.value).toBeLessThan(wageCap.value);
		expect(left.wages).toBe(wageCap.value - wages.value - 30_000);
		expect(wageLimit).toEqual({
			by: "league",
			cap: leagueCap?.value,
			left: leagueCap?.left,
		});
	});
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
