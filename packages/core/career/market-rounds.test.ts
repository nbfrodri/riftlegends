import { encodeFact } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { reread } from "./career.fixtures";
import {
	answersIn,
	careerOf,
	contractIn,
	limitsOf,
	type MarketGame,
	marketCareer,
	negotiationOf,
	offerBy,
	playDay,
	spend,
	teamOf,
} from "./market.fixtures";

// Plan 17, P7, D2 and W4 (#1617): free agents say whether an offer interests
// them and choose on the next market day.

const SUB = "shoal-sub";
const low = { player: SUB, fee: 0, salary: 20_000, years: 2 };
type Player = Parameters<typeof offerBy>[1]["player"];
const player = SUB as Player;

/** The salary for which the free agent is interested in the user's club. */
function interested(game: MarketGame, team = "forge") {
	const first = answersIn(game.send("market.offer", low));
	const salary = first.at(-1)?.ask ?? low.salary;
	if (first.at(-1)?.answer === "counter")
		game.send("market.offer", { ...low, salary });
	expect(negotiationOf(game, SUB, team)?.status).toBe("interested");
	return salary;
}
/** Plays days until a block has answers, and returns the block. */
function untilAnswered(game: MarketGame) {
	for (let days = 0; days < 30; days++) {
		const facts = playDay(game).filter(
			({ type }) => type !== "career.dayReached",
		);
		if (answersIn(facts).length) return facts;
	}
	throw new Error("nobody answered");
}

describe("a free agent (P7, D2)", () => {
	it("chooses on the next market day, before the day is played", () => {
		const game = marketCareer({ free: true });
		const salary = interested(game);
		expect(teamOf(game, SUB)).toBeNull();
		const facts = untilAnswered(game);
		expect(facts.slice(0, 2)).toMatchObject([
			{ type: "market.offerAnswered", by: "player", answer: "accept" },
			{
				type: "market.transferred",
				player: SUB,
				from: null,
				to: "forge",
				fee: 0,
			},
		]);
		expect(facts[2]?.type).not.toBe("finance.moved");
		expect(teamOf(game, SUB)).toBe("forge");
		expect(contractIn(game, SUB)).toMatchObject({ salary, untilSeason: 2027 });
		expect(careerOf(game).market.negotiations).toMatchObject([
			{ player: SUB, from: "forge", status: "over" },
		]);
		// He can play from that same day.
		expect(facts.some(({ type }) => type.startsWith("competition."))).toBe(
			true,
		);
	});

	it("compares every offer without knowing whose it is, and explains the ones he turns down", () => {
		const game = marketCareer({ free: true, team: "sunspoke" });
		const salary = interested(game, "sunspoke");
		offerBy(game, { ...low, player, from: "forge", salary: salary * 2 });
		expect(negotiationOf(game, SUB)?.status).toBe("interested");
		const facts = untilAnswered(game);
		const mine = facts.find(({ offerId }) =>
			String(offerId).includes("sunspoke"),
		);
		expect(mine).toMatchObject({
			by: "player",
			answer: "reject",
			components: expect.any(Array),
		});
		expect(answersIn(facts)).toEqual([
			{ by: "player", answer: "reject" },
			{ by: "player", answer: "accept" },
		]);
		expect(teamOf(game, SUB)).toBe("forge");
	});

	it("chooses the same once the career is closed and opened", () => {
		const game = marketCareer({ free: true });
		interested(game);
		const open = game.session();
		const live = untilAnswered(game);
		game.restore({
			...open,
			state: reread(open.state, [
				{ type: "contract.released", player: SUB, team: "shoal" },
			]),
		});
		expect(untilAnswered(game).map(encodeFact)).toEqual(live.map(encodeFact));
	});

	it("keeps the money of an offer until it is withdrawn, which spends its round", () => {
		const game = marketCareer({ free: true });
		const before = limitsOf(game, "forge").wages;
		const salary = interested(game);
		expect(limitsOf(game, "forge").wages).toBe(before - salary);
		const offerId = negotiationOf(game, SUB)?.offerId;
		const round = negotiationOf(game, SUB)?.round;
		expect(answersIn(game.send("market.withdraw", { offerId }))).toEqual([
			{ by: "club", answer: "withdrawn" },
		]);
		expect(negotiationOf(game, SUB)).toMatchObject({ round, status: "open" });
		expect(limitsOf(game, "forge").wages).toBe(before);
		expect(game.attempt("market.withdraw", { offerId })).toMatchObject({
			ok: false,
			error: { code: "wrong-action" },
		});
	});

	it("does not sign for a club that can no longer pay him", () => {
		const game = marketCareer({ free: true });
		interested(game);
		spend(game, "forge", limitsOf(game, "forge").wages + 1);
		const facts = untilAnswered(game);
		expect(answersIn(facts)).toEqual([{ by: "player", answer: "expired" }]);
		expect(teamOf(game, SUB)).toBeNull();
	});

	it("an offer the user never made cannot be withdrawn", () => {
		const game = marketCareer({ free: true });
		offerBy(game, { ...low, player, from: "sunspoke", salary: 200_000 });
		for (const offerId of [
			negotiationOf(game, SUB, "sunspoke")?.offerId,
			"market-2026-0-forge-nobody",
		])
			expect(game.attempt("market.withdraw", { offerId })).toMatchObject({
				ok: false,
				error: { code: "wrong-action" },
			});
	});
});
