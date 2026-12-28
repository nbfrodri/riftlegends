import { describe, expect, it } from "vitest";
import { pressContinue } from "./continue.fixtures";
import {
	careerOf,
	enrich,
	type MarketGame,
	marketOf,
	negotiationOf,
} from "./market.fixtures";
import { marketNegotiations } from "./market-negotiations";
import { everyone } from "./market-people";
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

	it("warns of the user's own talks when the other window closes first", {
		timeout: 120_000,
	}, () => {
		const { game } = offseason("G2 Esports");
		enrich(game, "G2 Esports");
		const player = everyone(marketOf(game).season).find(
			({ handle }) => handle === "Kiin",
		);
		if (!player) throw new Error("no Kiin");
		game.send("market.offer", {
			player: player.id,
			fee: 1_000,
			salary: 900_000,
			years: 2,
		});
		const talks = () => negotiationOf(game, player.id, "G2 Esports");
		expect(talks()).toMatchObject({ status: "open", asks: { by: "club" } });
		const id = `${talks()?.offerId}/1`;
		const due: number[] = [];
		/** Whether his talks go on when G2's own window warns that it closes. */
		const goesOn = () => {
			const rows = marketNegotiations(game.session().state) ?? [];
			return rows.some(
				(row) =>
					"player" in row &&
					row.player === player.id &&
					row.status !== "closed",
			);
		};
		const last: number[] = [];
		while (marketOf(game).day < 11) {
			for (const { kind, id: own } of pressContinue(game, {
				maxSeries: () => 4,
			}).stops) {
				if (kind === "due" && own === id) due.push(marketOf(game).day);
				if (kind === "lastDay" && goesOn()) last.push(marketOf(game).day);
			}
		}
		// Gen.G's league closes a week before G2's.
		expect(due).toEqual([4]);
		expect(last).toEqual([]);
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
