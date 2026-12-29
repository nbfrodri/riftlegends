import * as fc from "fast-check";
import { expect } from "vitest";
import { reject } from "../server/reject";
import type { Fact } from "./career.fixtures";
import {
	careerOf,
	change,
	type MarketGame,
	negotiationOf,
	offerBy,
} from "./market.fixtures";
import { offerStaffFrom } from "./staff-market";
import { asClub, type StaffGame, staffMarket } from "./staff-market.fixtures";

// Everything the user and other clubs do in a market, at random (plans 17 and
// 29). A few people and good offers, sent again and again, reach the last
// round of every negotiation.

const PLAYERS = ["forge-sub", "shoal-sub", "breakwater-sub", "forge-mid"];
const HEAD = { role: "headCoach" };
const post = fc.constantFrom(
	HEAD,
	{ role: "analyst", slot: 0 },
	{ role: "analyst", slot: 1 },
);
const terms = {
	salary: fc.constantFrom(1, 150_000, 400_000),
	years: fc.constantFrom(1, 3),
};
const signing = {
	player: fc.constantFrom(...PLAYERS),
	/** Whether to give what they asked for in the last round. */
	agrees: fc.boolean(),
	...terms,
};
const hiring = { staff: fc.constantFrom("kit", "flo", "bo"), post, ...terms };
const fee = fc.constantFrom(0, 300_000, 900_000);
// Listing and releasing are rare, or they would cut the negotiations short.
const step = fc.oneof(
	{
		weight: 12,
		arbitrary: fc.record({ do: fc.constant("sign" as const), fee, ...signing }),
	},
	{
		weight: 12,
		arbitrary: fc.record({ do: fc.constant("hire" as const), ...hiring }),
	},
	{
		weight: 9,
		arbitrary: fc.record({
			do: fc.constant("rival" as const),
			fee,
			player: fc.constantFrom("forge-sub", "forge-mid"),
			...terms,
		}),
	},
	{
		weight: 3,
		arbitrary: fc.record({ do: fc.constant("poach" as const), ...hiring }),
	},
	{
		weight: 9,
		arbitrary: fc.record({
			do: fc.constant("answer" as const),
			answer: fc.constantFrom("sell", "reject", "negotiate", "negotiate"),
			// Also more than anyone would pay, so they come back with less.
			fee: fc.constantFrom(300_000, 900_000_000),
		}),
	},
	{
		weight: 9,
		arbitrary: fc.record({
			do: fc.constant("request" as const),
			player: fc.constantFrom("forge-mid", "forge-mid", "forge-sub"),
			answer: fc.constantFrom("accept", "reject"),
		}),
	},
	{
		weight: 1,
		arbitrary: fc.record({
			do: fc.constant("list" as const),
			player: fc.constantFrom("forge-mid", "forge-sub", "shoal-sub"),
			listed: fc.boolean(),
		}),
	},
	{
		weight: 1,
		arbitrary: fc.record({
			do: fc.constant("release" as const),
			player: fc.constantFrom("forge-mid", "forge-sub", "forge-top"),
		}),
	},
	{
		weight: 3,
		arbitrary: fc.record({
			do: fc.constant("sack" as const),
			staff: fc.constantFrom("kit", "bo", "cy"),
		}),
	},
	{
		weight: 3,
		arbitrary: fc.record({
			do: fc.constantFrom("withdraw" as const, "play" as const),
		}),
	},
);
type Step = typeof step extends fc.Arbitrary<infer S> ? S : never;
/** Several of a kind in a row, as someone who haggles sends them. */
export const marketSteps = fc
	.array(fc.tuple(step, fc.integer({ min: 1, max: 5 })), {
		minLength: 1,
		maxLength: 8,
	})
	.map((some) => some.flatMap(([next, times]) => Array(times).fill(next)))
	.map((all) => all as Step[]);

/** What another club does: its refusal is thrown by the fixture. */
function others(run: () => Fact[]) {
	try {
		return { ok: true, facts: run() };
	} catch (error) {
		expect(error).not.toBeInstanceOf(RangeError);
		return reject("wrong-action");
	}
}

const waiting = (game: MarketGame, status: string) =>
	careerOf(game).market.negotiations.find((offer) => offer.status === status)
		?.offerId ?? "market-2026-0-forge-nobody";

/** Sends one step; the answer says if the market took it. */
export function takeStep(game: StaffGame, next: Step) {
	const { do: kind, ...payload } = next;
	switch (next.do) {
		case "sign": {
			const { agrees, ...offer } = payload as typeof next;
			const { asks } = negotiationOf(game, next.player) ?? {};
			const wage = agrees && asks?.by === "player" && { salary: asks.amount };
			return game.attempt("market.offer", { ...offer, ...wage });
		}
		case "hire": {
			const { post: wanted, ...renewal } = payload as typeof next;
			const hired = game.attempt("staff.offer", { ...renewal, post: wanted });
			return hired.ok ? hired : game.attempt("staff.offer", renewal);
		}
		case "rival":
			return others(() => {
				const facts = offerBy(game, { ...payload, from: "shoal" } as never);
				game.told.push(...facts);
				return facts;
			});
		case "poach":
			return others(() =>
				asClub(game, offerStaffFrom, { ...payload, from: "shoal" }),
			);
		case "answer": {
			const { answer, fee: asked } = next;
			return game.attempt("market.answer", {
				offerId: waiting(game, "received"),
				answer,
				...(answer === "negotiate" && { fee: asked }),
			});
		}
		case "request":
			return game.attempt("market.answerRequest", payload);
		case "list":
			return game.attempt("market.setListed", payload);
		case "release":
			return game.attempt("contract.release", payload);
		case "sack":
			return game.attempt("staff.release", payload);
		case "withdraw":
			return game.attempt("market.withdraw", {
				offerId: waiting(game, "interested"),
			});
		default: {
			const { pending } = game.season()?.season ?? {};
			if (pending)
				return game.attempt("season.simulateSeries", { series: pending });
			const { day } = game.query("season.overview", {});
			return game.attempt("season.playDay", { day: day as number });
		}
	}
}

/** A market with two players free and one who wants out from the start (R3). */
export function busyMarket() {
	const game = staffMarket();
	for (const player of ["shoal-sub", "breakwater-sub"])
		game.move({
			type: "contract.released",
			player,
			team: player.replace("-sub", ""),
		});
	const unsettled = ["forge-mid"] as never;
	change(game, { market: { ...careerOf(game).market, unsettled } });
	return game;
}
