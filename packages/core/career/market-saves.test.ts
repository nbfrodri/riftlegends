import * as fc from "fast-check";
import { beforeAll, expect, it } from "vitest";
import type { Fact } from "./career.fixtures";
import { answersIn, careerOf } from "./market.fixtures";
import { busyMarket, marketSteps, takeStep } from "./market-steps.fixtures";
import { known, reopened, type StaffGame } from "./staff-market.fixtures";

// Whatever the market accepts, of players and staff together, the career saves
// it and opens again (plans 17 and 29; #1941).

let game: StaffGame;
let opened: ReturnType<StaffGame["session"]>;
let start: number;
const seen = new Set<string>();
beforeAll(() => {
	game = busyMarket();
	opened = game.session();
	start = game.told.length;
});

// 200 markets in short cases, so that a busy CPU does not reach the time limit.
const SEEDS = Array.from({ length: 20 }, (_, index) => index + 1);

it.each(SEEDS)("opens again after every command (%i)", async (seed) => {
	await fc.assert(
		fc.property(marketSteps, (all) => {
			game.restore(opened);
			game.told.length = start;
			for (const next of all) {
				const done = takeStep(game, next);
				if (!done.ok || !("facts" in done)) continue;
				const facts = done.facts as Fact[];
				known(facts);
				for (const { by, answer } of answersIn(facts))
					seen.add(`${by} ${answer}`);
				for (const { type, answer, player } of facts)
					if (type === "market.listed") seen.add(type);
					else if (type === "contract.released" && player)
						seen.add("player released");
					else if (/^player\./.test(type)) seen.add(`${type} ${answer ?? ""}`);
				for (const { round, status } of careerOf(game).market.negotiations)
					seen.add(`${round} ${status}`);
				const { career } = reopened(game);
				expect(career?.market).toEqual(careerOf(game).market);
			}
		}),
		{ numRuns: 10, seed },
	);
});

it("reaches the last round of every kind of negotiation", () => {
	expect([...seen]).toEqual(
		expect.arrayContaining([
			"3 interested",
			"3 over",
			"3 received",
			"staff interested",
			"staff accept",
			"player interested",
			"player accept",
			"club withdrawn",
			"market.listed",
			"player released",
			"player.requested ",
			"player.requestResolved accept",
			"player.requestResolved reject",
		]),
	);
});
