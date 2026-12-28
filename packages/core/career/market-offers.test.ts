import {
	encodeFact,
	financeFacts,
	MAX_CONTRACT_MONEY,
	staffContract,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { unspentOf } from "../finance/season-finances";
import { careerCore, reread } from "./career.fixtures";
import { toNextSeries } from "./continue.fixtures";
import {
	answersIn,
	careerOf,
	change,
	contractIn,
	type MarketGame,
	marketCareer,
	marketContent,
	negotiationOf,
	onDay,
	sign,
	teamOf,
} from "./market.fixtures";
import { projectFacts } from "./projections";

// Plan 17, N1, N2, N5 and N6 (#1617): what the user offers for a player of
// another club or to one of theirs, and who answers.

const SUB = "shoal-sub";
const MINIMUM = 20_000;
const low = { player: SUB, fee: 0, salary: MINIMUM, years: 2 };

const refused = (code: string, params = {}) => ({
	ok: false,
	error: { code, params },
});
const askOf = (answers: ReturnType<typeof answersIn>) => {
	const ask = answers.at(-1)?.ask;
	if (ask === undefined) throw new Error("nobody asked for more");
	return ask;
};
const priceOf = (game: MarketGame) =>
	askOf(answersIn(game.send("market.offer", low)));
/** Offers `terms`, and then the salary he asks for, if he does. */
function accepted(game: MarketGame, terms: typeof low) {
	const { ask } = answersIn(game.send("market.offer", terms)).at(-1) ?? {};
	if (ask !== undefined) game.send("market.offer", { ...terms, salary: ask });
	return ask ?? terms.salary;
}
const left = (game: MarketGame, team: string) => {
	const { finances } = careerOf(game);
	return finances ? unspentOf(finances, team) : 0;
};

describe("buying a player under contract (N1, N2)", () => {
	it("agrees with the club, then with the player, and closes at once", () => {
		const game = marketCareer();
		const before = { forge: left(game, "forge"), shoal: left(game, "shoal") };
		const old = contractIn(game, SUB);

		const first = game.send("market.offer", low);
		expect(answersIn(first)).toEqual([
			{ by: "club", answer: "counter", ask: expect.any(Number) },
		]);
		const fee = askOf(answersIn(first));
		expect(negotiationOf(game, SUB)).toMatchObject({
			round: 1,
			status: "open",
			asks: { by: "club", amount: fee },
		});

		const second = answersIn(game.send("market.offer", { ...low, fee }));
		expect(second).toEqual([
			{ by: "club", answer: "accept" },
			{ by: "player", answer: "counter", ask: expect.any(Number) },
		]);
		expect(teamOf(game, SUB)).toBe("shoal");

		const salary = askOf(second);
		const third = game.send("market.offer", { ...low, fee, salary });
		expect(answersIn(third)).toEqual([
			{ by: "club", answer: "accept" },
			{ by: "player", answer: "accept" },
		]);
		expect(third.map(({ type }) => type)).toEqual([
			"market.offerMade",
			"market.offerAnswered",
			"market.offerAnswered",
			"market.transferred",
			"finance.moved",
			"finance.moved",
		]);
		for (const fact of third.slice(4))
			expect(financeFacts.schema.safeParse(fact).success).toBe(true);
		expect(teamOf(game, SUB)).toBe("forge");
		expect(left(game, "forge")).toBe(before.forge - fee);
		expect(left(game, "shoal")).toBe(before.shoal + fee);
		const signed = contractIn(game, SUB);
		expect(signed).toEqual({
			player: SUB,
			salary,
			untilSeason: 2027,
			buyout: third[0]?.buyout,
			estimated: [],
		});
		expect(signed?.buyout).not.toBe(old?.buyout);
		expect(careerOf(game).market).toEqual({
			negotiations: [
				{ ...negotiationOf(game, SUB), status: "over", round: 3, salary },
			],
			unsettled: [],
			joined: { [SUB]: 2026 },
			requests: [],
			askedWindow: 0,
			listed: [],
			treatment: {},
			extended: [],
		});
	});

	it("explains the player's answer without the hidden threshold", () => {
		const game = marketCareer();
		const facts = game.send("market.offer", { ...low, fee: priceOf(game) });
		const answer = facts.at(-1);
		expect(answer?.components).toHaveLength(6);
		expect(Object.keys(answer ?? {}).sort()).toEqual([
			"answer",
			"ask",
			"by",
			"components",
			"day",
			"offerId",
			"position",
			"type",
		]);
		expect(JSON.stringify(careerOf(game).market)).not.toMatch(
			/threshold|utility/,
		);
	});

	it("only accepts or rejects in the third round, and then it is over", () => {
		const game = marketCareer();
		game.send("market.offer", low);
		game.send("market.offer", low);
		expect(answersIn(game.send("market.offer", low))).toEqual([
			{ by: "club", answer: "reject" },
		]);
		expect(negotiationOf(game, SUB)?.status).toBe("over");
		expect(negotiationOf(game, SUB)).not.toHaveProperty("asks");
		expect(game.attempt("market.offer", low)).toEqual(
			refused("negotiation-over"),
		);
	});

	it("nor does the player ask for more in it", () => {
		const game = marketCareer();
		const fee = priceOf(game);
		expect(
			answersIn(game.send("market.offer", { ...low, fee })).at(-1)?.answer,
		).toBe("counter");
		const last = game.send("market.offer", { ...low, fee });
		expect(answersIn(last)).toEqual([
			{ by: "club", answer: "accept" },
			{ by: "player", answer: "reject" },
		]);
		expect(negotiationOf(game, SUB)?.status).toBe("over");
		expect(teamOf(game, SUB)).toBe("shoal");
	});

	it("dates the signing to the day of the market", () => {
		const game = careerCore({ fictional: marketContent() });
		const terms = { team: "forge", content: "fictional", seed: 7 };
		const created = game.send("career.create", terms);
		const fee = priceOf(game);
		const salary = askOf(answersIn(game.send("market.offer", { ...low, fee })));
		const facts = game.send("market.offer", { ...low, fee, salary });
		expect(facts).toContainEqual(
			expect.objectContaining({ type: "market.transferred", day: -1 }),
		);
		const { moves } = projectFacts(null, [...created, ...facts] as never).rows;
		expect(moves).toMatchObject([{ person: SUB, to: "forge", day: -1 }]);
	});

	it("pays exactly the clause for a fee that reaches it, and the club cannot refuse", () => {
		const game = marketCareer();
		sign(game, SUB, { buyout: 1_000 });
		const facts = game.send("market.offer", { ...low, fee: 5_000 });
		expect(facts[0]).toMatchObject({ kind: "buyout", fee: 1_000 });
		// The player still can.
		expect(answersIn(facts).map(({ by }) => by)).toEqual(["player"]);
	});

	it("an offer nobody has to answer any more holds no money", () => {
		const game = marketCareer();
		const all = left(game, "forge");
		sign(game, SUB, { buyout: all });
		game.send("market.offer", { ...low, fee: all });
		expect(negotiationOf(game, SUB)?.status).toBe("open");
		sign(game, "breakwater-sub", { buyout: all });
		expect(
			game.attempt("market.offer", {
				...low,
				player: "breakwater-sub",
				fee: all,
			}),
		).toMatchObject({ ok: true });
	});
});

describe("renewing (N1)", () => {
	it("needs no window nor club, and replaces the contract", () => {
		const game = marketCareer();
		const renewal = { ...low, player: "forge-mid", years: 3 };
		const first = answersIn(game.send("market.offer", renewal));
		expect(first.map(({ by }) => by)).toEqual(["player"]);
		const salary = askOf(first);
		const facts = game.send("market.offer", { ...renewal, salary });
		expect(facts.at(-1)).toMatchObject({
			type: "contract.renewed",
			player: "forge-mid",
			team: "forge",
			contract: { salary, untilSeason: 2028 },
		});
		expect(contractIn(game, "forge-mid")).toMatchObject({
			salary,
			untilSeason: 2028,
			estimated: [],
		});
		expect(
			careerOf(game).contracts.filter(
				(contract) => "player" in contract && contract.player === "forge-mid",
			),
		).toHaveLength(1);
		expect(teamOf(game, "forge-mid")).toBe("forge");
	});

	it("is agreed once per window", () => {
		const game = marketCareer();
		const renewal = { ...low, player: "forge-mid", years: 3 };
		accepted(game, renewal);
		expect(game.attempt("market.offer", renewal)).toEqual(
			refused("negotiation-over"),
		);
		expect(() => reread(game.session().state)).not.toThrow();
	});

	it("waits for the next window with whoever has just signed", () => {
		const game = marketCareer();
		const fee = priceOf(game);
		accepted(game, { ...low, fee });
		expect(teamOf(game, SUB)).toBe("forge");
		expect(game.attempt("market.offer", low)).toEqual(
			refused("negotiation-over"),
		);
		expect(() => reread(game.session().state)).not.toThrow();
	});

	it("does not shorten the contract he has, and takes no fee", () => {
		const game = marketCareer();
		sign(game, "forge-mid", { untilSeason: 2028 });
		const renewal = { ...low, player: "forge-mid" };
		expect(game.attempt("market.offer", renewal)).toEqual(
			refused("invalid-command", { path: "years" }),
		);
		expect(
			game.attempt("market.offer", { ...renewal, years: 3, fee: 1 }),
		).toEqual(refused("invalid-command", { path: "fee" }));
	});

	it("also signs whoever stayed with a finished contract", () => {
		const game = marketCareer();
		sign(game, "forge-mid", { untilSeason: 2025 });
		const renewal = { ...low, player: "forge-mid" };
		const salary = askOf(answersIn(game.send("market.offer", renewal)));
		game.send("market.offer", { ...renewal, salary });
		expect(contractIn(game, "forge-mid")?.untilSeason).toBe(2027);
	});
});

describe("someone with a contract as staff (plan 30)", () => {
	/** `id` also works for a club, which signed him until `untilSeason`. */
	const hired = (game: MarketGame, id: string, untilSeason: number) =>
		change(game, {
			contracts: [
				...careerOf(game).contracts.filter(
					(contract) => !("player" in contract && contract.player === id),
				),
				staffContract(1).parse({
					staff: id,
					salary: 50_000,
					untilSeason,
					estimated: [],
				}),
			],
		});

	it("is not offered to play while it is in force, by his club or another", () => {
		const own = marketCareer();
		hired(own, "forge-sub", 2026);
		expect(
			own.attempt("market.offer", { ...low, player: "forge-sub" }),
		).toEqual(refused("invalid-command", { path: "player" }));
		const free = marketCareer({ free: true });
		hired(free, SUB, 2026);
		expect(free.attempt("market.offer", low)).toEqual(
			refused("invalid-command", { path: "player" }),
		);
	});

	it("signs one contract in place of the one that ended", () => {
		const game = marketCareer();
		hired(game, "forge-sub", 2025);
		const terms = { ...low, player: "forge-sub" };
		const salary = accepted(game, terms);
		expect(
			careerOf(game).contracts.filter(
				(contract) =>
					("player" in contract ? contract.player : contract.staff) ===
					"forge-sub",
			),
		).toMatchObject([{ player: "forge-sub", salary }]);
	});
});

describe("what never reaches anyone", () => {
	it("N5: the board's limits and the league's rules", () => {
		const game = marketCareer();
		const all = left(game, "forge");
		sign(game, SUB, { buyout: all + 7 });
		expect(
			game.attempt("market.offer", { ...low, fee: MAX_CONTRACT_MONEY }),
		).toEqual(refused("over-budget", { by: 7 }));
		expect(
			game.attempt("market.offer", { ...low, salary: MAX_CONTRACT_MONEY }),
		).toMatchObject(refused("over-wage-cap", { by: expect.any(Number) }));
		expect(
			game.attempt("market.offer", { ...low, salary: MINIMUM - 1 }),
		).toEqual(refused("league-rule", { rule: "minimumSalary", by: 1 }));
		expect(careerOf(game).market.negotiations).toEqual([]);
	});

	it("D3: what an unanswered offer already holds", () => {
		const game = marketCareer({ free: true });
		const beyond = () => {
			const result = game.attempt("market.offer", {
				...low,
				player: "breakwater-sub",
				salary: MAX_CONTRACT_MONEY,
			});
			return result.ok ? 0 : Number(result.error.params.by);
		};
		const before = beyond();
		const salary = accepted(game, low);
		expect(negotiationOf(game, SUB)?.status).toBe("interested");
		expect(beyond()).toBe(before + salary);
	});

	it("W2: anything but a renewal outside a window", () => {
		const game = marketCareer();
		onDay(game, 40);
		expect(game.attempt("market.offer", low)).toEqual(refused("window-closed"));
		expect(
			game.attempt("market.offer", { ...low, player: "forge-mid" }),
		).toMatchObject({ ok: true });
	});

	it("anything while a day is half played, also once the user's series ended", () => {
		const game = marketCareer();
		toNextSeries(game);
		const { day } = game.query("season.overview", {});
		const today = () => game.query("season.overview", {}).day === day;
		const wrong = { ok: false, error: { code: "wrong-action" } };
		// A renewal needs no window.
		const renewal = { ...low, player: "forge-mid" };
		let halves = 0;
		while (today()) {
			const pending = game.season()?.season?.pending;
			if (pending) game.send("season.simulateSeries", { series: pending });
			else game.send("season.playDay", { day: day as number, maxSeries: 1 });
			if (!today()) break;
			halves++;
			expect(game.attempt("market.offer", renewal)).toMatchObject(wrong);
		}
		expect(halves).toBeGreaterThan(0);
		expect(game.attempt("market.offer", renewal)).toMatchObject({ ok: true });
	});

	it("unknown players, and those another club keeps with no contract", () => {
		const game = marketCareer();
		sign(game, SUB, { untilSeason: 2025 });
		for (const player of ["nobody", SUB])
			expect(game.attempt("market.offer", { ...low, player })).toEqual(
				refused("wrong-action"),
			);
	});
});

describe("the career read back (N6)", () => {
	it("goes on from the middle of a negotiation as if it had not closed", () => {
		const game = marketCareer();
		const fee = priceOf(game);
		const { session } = game;
		const open = session();
		const live = game.send("market.offer", { ...low, fee });
		const kept = session();
		game.restore({ ...open, state: reread(open.state) });
		const back = game.send("market.offer", { ...low, fee });
		expect(back.map(encodeFact)).toEqual(live.map(encodeFact));
		expect(careerOf(game).market).toEqual(kept.state.career?.market);
	});

	it("a command sent twice at the same position is made once", () => {
		const game = marketCareer();
		const before = game.session();
		const live = game.send("market.offer", low);
		// The same seed, state and offer: the same answer (P4).
		game.restore(before);
		expect(game.send("market.offer", low)).toEqual(live);
	});
});

it("no offer of the catalog's reaches a RangeError or breaks a limit", async () => {
	const start = marketCareer();
	start.move({ type: "contract.released", player: "sunspoke-sub", team: "x" });
	const opened = start.session();
	const money = fc.oneof(
		fc.integer({ min: 0, max: 3_000_000 }),
		fc.constantFrom(0, MINIMUM, MAX_CONTRACT_MONEY),
	);
	const offer = fc.record({
		player: fc.constantFrom(SUB, "shoal-mid", "forge-mid", "sunspoke-sub"),
		fee: money,
		salary: money,
		years: fc.constantFrom(1, 2, 3),
	});
	await fc.assert(
		fc.property(fc.array(offer, { minLength: 1, maxLength: 5 }), (offers) => {
			start.restore(opened);
			for (const terms of offers) {
				const before = start.session();
				const result = start.attempt("market.offer", terms);
				if (!result.ok) expect(start.session()).toEqual(before);
				expect(left(start, "forge")).toBeGreaterThanOrEqual(0);
				for (const team of ["forge", "shoal"]) {
					const people = careerOf(start).contracts.filter(
						(contract) =>
							"player" in contract && teamOf(start, contract.player) === team,
					);
					expect(people.length).toBeLessThanOrEqual(20);
				}
			}
			expect(() => reread(start.session().state)).not.toThrow();
		}),
		{ numRuns: 40 },
	);
});
