import {
	MAX_CONTRACT_MONEY,
	type PlayerContract,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { beforeAll, expect, it } from "vitest";
import { unspentOf } from "../finance/season-finances";
import { min } from "../math/int";
import { reread } from "./career.fixtures";
import {
	answersIn,
	careerOf,
	limitsOf,
	type MarketGame,
	marketCareer,
	offerBy,
	teamOf,
} from "./market.fixtures";

// Whatever anyone sends to the market (plans 17 and 30; #1617), nobody signs
// twice, no money appears and no club spends what it does not have.

const CLUBS = ["forge", "shoal", "breakwater", "sunspoke"];
const PLAYERS = [
	"shoal-sub",
	"breakwater-sub",
	"sunspoke-mid",
	"forge-sub",
	"forge-mid",
].map((id) => id as PlayerContract["player"]);
const money = fc.oneof(
	fc.integer({ min: 0, max: 2_000_000 }),
	fc.constantFrom(20_000, 300_000, MAX_CONTRACT_MONEY),
);
const terms = {
	player: fc.constantFrom(...PLAYERS),
	fee: fc.oneof(fc.constant(0), money),
	salary: money,
	years: fc.constantFrom(1, 2, 3),
};
const step = fc.oneof(
	fc.record({ do: fc.constant("offer" as const), ...terms }),
	fc.record({
		do: fc.constant("rival" as const),
		from: fc.constantFrom(...CLUBS.slice(1)),
		...terms,
	}),
	fc.record({
		do: fc.constant("answer" as const),
		answer: fc.constantFrom("sell", "reject", "negotiate"),
		fee: money,
	}),
	fc.record({ do: fc.constantFrom("withdraw" as const, "play" as const) }),
);
type Step = typeof step extends fc.Arbitrary<infer S> ? S : never;

function run(game: MarketGame, next: Step) {
	const { negotiations } = careerOf(game).market;
	const waiting = (status: string) =>
		negotiations.find((offer) => offer.status === status)?.offerId ??
		"market-2026-0-forge-nobody";
	if (next.do === "offer") {
		const { do: _, ...offer } = next;
		return game.attempt("market.offer", offer);
	}
	if (next.do === "rival") {
		const { do: _, ...offer } = next;
		try {
			return { ok: true, facts: offerBy(game, offer) };
		} catch (error) {
			// The fixture throws the core's refusal; anything else is a defect.
			expect(error).not.toBeInstanceOf(RangeError);
			return { ok: false };
		}
	}
	if (next.do === "answer") {
		const { answer, fee } = next;
		return game.attempt("market.answer", {
			offerId: waiting("received"),
			answer,
			...(answer === "negotiate" && { fee }),
		});
	}
	if (next.do === "withdraw")
		return game.attempt("market.withdraw", { offerId: waiting("interested") });
	const { day } = game.query("season.overview", {});
	if (game.season()?.season?.pending)
		return game.attempt("season.simulateSeries", {
			series: game.season()?.season?.pending as string,
		});
	return game.attempt("season.playDay", { day: day as number });
}

let game: MarketGame;
let opened: ReturnType<MarketGame["session"]>;
const kinds = new Set<string>();
beforeAll(() => {
	game = marketCareer({ free: true });
	opened = game.session();
});

// Playing days and reading the career back is what takes time, so the hundred
// random markets go in four tests.
it.each([1617, 1618, 1619, 1620])(
	"keeps the clubs' money, their limits and one contract per player (%i)",
	async (seed) => {
		game.restore(opened);
		const left = () => {
			const { finances } = careerOf(game);
			if (!finances) throw new Error("no finances");
			return CLUBS.map((team) => unspentOf(finances, team));
		};
		const total = (amounts: readonly number[]) =>
			amounts.reduce((sum, amount) => sum + amount, 0);
		const start = total(left());
		const roomLeft = () => CLUBS.map((team) => limitsOf(game, team));
		const opening = roomLeft();
		await fc.assert(
			fc.property(fc.array(step, { minLength: 1, maxLength: 12 }), (steps) => {
				game.restore(opened);
				for (const next of steps) {
					const before = game.session();
					const result = run(game, next);
					if (!result.ok) {
						expect(game.session()).toEqual(before);
						continue;
					}
					if ("facts" in result)
						for (const { answer } of answersIn(result.facts as never))
							kinds.add(String(answer));
					expect(total(left())).toBe(start);
					for (const amount of left()) expect(amount).toBeGreaterThanOrEqual(0);
					for (const [i, room] of roomLeft().entries()) {
						// A club may open above its cap, but never goes further.
						expect(room.wages).toBeGreaterThanOrEqual(
							min(0, opening[i]?.wages ?? 0),
						);
						expect(room.transfers).toBeGreaterThanOrEqual(0);
						expect(room.rosterSpots).toBeGreaterThanOrEqual(0);
					}
					const signed = careerOf(game).contracts.flatMap((contract) =>
						"player" in contract ? [contract.player] : [],
					);
					expect(new Set(signed).size).toBe(signed.length);
					for (const player of PLAYERS)
						expect([player, signed.includes(player)]).toEqual([
							player,
							teamOf(game, player) !== null,
						]);
				}
				expect(() => reread(game.session().state)).not.toThrow();
			}),
			{ numRuns: 25, seed },
		);
	},
);

it("reaches every kind of answer", () => {
	expect([...kinds].sort()).toEqual([
		"accept",
		"counter",
		"expired",
		"interested",
		"reject",
		"withdrawn",
	]);
});
