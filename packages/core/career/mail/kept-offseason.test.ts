import { describe, expect, it } from "vitest";
import { careerCore, type Fact, playToTheEnd } from "../career.fixtures";
import {
	answersIn,
	contractIn,
	enrich,
	marketContent,
	negotiationOf,
	offerBy,
} from "../market.fixtures";
import { staffMarket } from "../staff-market.fixtures";
import { id, kept } from "./kept.fixtures";
import { keptOf, mailOf } from "./mail.fixtures";

// Plan 56, G1 (#2122), in the days without series (plan 17, W6 and W7; #1741):
// most facts have no day of their own, so each message is of the day the
// career rested on.

describe("a season that opens in November", () => {
	it("dates each message on the day it happened, before 1 January too", () => {
		const game = careerCore({ fictional: marketContent() });
		const facts: Fact[] = game.send("career.create", {
			team: "forge",
			content: "fictional",
			seed: 7,
		});
		facts.push(...playToTheEnd(game, "forge", () => 100));
		const dayAt = new Map<unknown, number>();
		const keep = (sent: readonly Fact[], day: number) => {
			for (const { position } of sent) dayAt.set(position, day);
			facts.push(...sent);
		};
		const today = () =>
			game.query("season.overview", {}) as { day: number; today?: number };
		const opened = game.send("career.nextSeason", {});
		keep(opened, Number(today().today));
		for (let { day } = today(); day < 7; { day } = today())
			keep(game.send("season.playDay", { day }), day);

		const messages = keptOf(game, facts).messages.filter(
			({ year }) => year === 2027,
		);
		expect(messages.map(({ kind, day }) => [kind, day])).toEqual([
			["requests", -10],
			["ending", -45],
		]);
		for (const { day, position } of messages)
			expect(day).toBe(dayAt.get(position));
	});
});

describe("someone who signs with another club", () => {
	/** Forge hears a price for Breakwater's substitute, and Shoal pays it. */
	function beaten() {
		const game = staffMarket();
		enrich(game, "forge");
		enrich(game, "shoal");
		const player = id("breakwater-sub");
		const terms = { player, salary: 900_000, years: 2 };
		const asked = answersIn(game.send("market.offer", { ...terms, fee: 1 }));
		expect(asked.at(-1)).toMatchObject({ answer: "counter" });
		const fee = contractIn(game, player)?.buyout ?? 0;
		game.told.push(...offerBy(game, { from: "shoal", ...terms, fee }));
		expect(negotiationOf(game, player, "forge")).toMatchObject({ lost: true });
		return game;
	}

	it("ends the user's talk, once and with nothing left to answer", () => {
		const game = beaten();
		expect(mailOf(game)).toEqual([]);
		expect(kept(game)).toMatchObject({
			messages: [{ kind: "talks", club: "breakwater", outcome: "expired" }],
			waiting: {},
		});
	});
});
