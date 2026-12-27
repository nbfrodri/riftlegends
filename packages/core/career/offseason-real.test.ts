import { describe, expect, it } from "vitest";
import { pressContinue } from "./continue.fixtures";
import { careerOf, type MarketGame, marketOf } from "./market.fixtures";
import { playYear, realMarket } from "./market-years.fixtures";

// The real offseason of a second season, seed 7 (plan 17, W6 and W7; #1741).
// Before, one «Continuar» played it whole: three of G2's players asked to
// renew and were refused without the user being told.

const openRequests = (game: MarketGame) =>
	careerOf(game).market.requests.filter(({ status }) => status === "open");

/** The offseason of `team`, played with «Continuar» until its first series. */
function offseason(team: string) {
	const game = realMarket(7, team);
	playYear(game);
	const opened = game.send("career.nextSeason", {});
	return { game, opened };
}

describe("the offseason, with «Continuar»", () => {
	it("never closes a request before stopping for it", {
		timeout: 120_000,
	}, () => {
		const { game } = offseason("G2 Esports");
		const asked = openRequests(game);
		expect(asked).toHaveLength(3);
		const warned = new Set<string>();
		let expired = 0;
		while (openRequests(game).length) {
			const { facts, stops } = pressContinue(game, { maxSeries: () => 4 });
			for (const { type, player, answer } of facts)
				if (type === "player.requestResolved" && answer === "expired") {
					expect(warned).toContain(player);
					expired++;
				}
			for (const { kind, id } of stops) if (kind === "due") warned.add(id);
			if (!stops.length) break;
		}
		expect([...warned]).toEqual(
			expect.arrayContaining(asked.map(({ player }) => player)),
		);
		expect(expired).toBe(3);
	});

	it("brings T1 offers it has a day to answer", { timeout: 120_000 }, () => {
		const { game } = offseason("T1");
		let received = 0;
		for (;;) {
			const { facts, stops } = pressContinue(game, { maxSeries: () => 4 });
			const offers = facts.filter(
				({ type, to, kind }) =>
					type === "market.offerMade" && to === "T1" && kind === "transfer",
			);
			for (const { offerId } of offers) {
				received++;
				expect(stops).toContainEqual({ kind: "offer", id: `${offerId}/1` });
				expect(
					game.attempt("market.answer", { offerId, answer: "reject" }),
				).toMatchObject({ ok: true });
			}
			if (!stops.length || marketOf(game).day > 18) break;
		}
		expect(received).toBeGreaterThan(0);
	});
});
