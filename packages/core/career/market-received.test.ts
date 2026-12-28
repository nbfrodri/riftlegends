import { describe, expect, it } from "vitest";
import { unspentOf } from "../finance/season-finances";
import {
	answersIn,
	marketCareer as anyCareer,
	careerOf,
	change,
	contractIn,
	enrich,
	limitsOf,
	type MarketGame,
	negotiationOf,
	offerBy,
	playDay,
	sign,
	spend,
	teamOf,
} from "./market.fixtures";

// Plan 17, N3 and N4 (#1617): another club wants a player of the user's.

const SUB = "shoal-sub";
type Offer = Parameters<typeof offerBy>[1];
const low: Offer = {
	from: "forge",
	player: SUB as Offer["player"],
	fee: 0,
	salary: 20_000,
	years: 2,
};
const wrong = { ok: false, error: { code: "wrong-action", params: {} } };

const left = (game: MarketGame, team: string) => {
	const { finances } = careerOf(game);
	return finances ? unspentOf(finances, team) : 0;
};
const offered = (game: MarketGame) => negotiationOf(game, SUB, "forge");
const answer = (game: MarketGame, answers: object) =>
	game.send("market.answer", { offerId: offered(game)?.offerId, ...answers });
const refuse = (game: MarketGame, answers: object) =>
	game.attempt("market.answer", {
		offerId: offered(game)?.offerId,
		...answers,
	});

const marketCareer = (options: Parameters<typeof anyCareer>[0] = {}) =>
	anyCareer({ ...options, team: "shoal" });

/** A game with an offer the player wants, for `fee`. */
function wanted(options: Parameters<typeof marketCareer>[0] = {}, fee = 1_000) {
	const probe = marketCareer(options);
	const ask = answersIn(offerBy(probe, low)).at(-1)?.ask ?? low.salary;
	const game = marketCareer(options);
	const facts = offerBy(game, { ...low, fee, salary: ask });
	return { game, facts, salary: ask };
}
/** Renews him, as the user, for what he asks after `salary`. */
function renewed(game: MarketGame, salary: number) {
	const terms = { player: SUB, fee: 0, salary, years: 2 };
	const facts = game.send("market.offer", terms);
	const { ask } = answersIn(facts).at(-1) ?? {};
	return ask ? game.send("market.offer", { ...terms, salary: ask }) : facts;
}
/** What Shoal's club would ask for him. */
const price = () => {
	const game = marketCareer();
	change(game, { team: "breakwater" });
	return answersIn(offerBy(game, low))[0]?.ask ?? 0;
};

describe("an offer for a player of the user's (N3)", () => {
	it("waits for the user, says whether he wants to go, and holds its money", () => {
		const { game, facts, salary } = wanted();
		expect(facts).toMatchObject([
			{ type: "market.offerMade", from: "forge", to: "shoal", fee: 1_000 },
			{ by: "player", answer: "accept", components: expect.any(Array) },
		]);
		expect(offered(game)).toMatchObject({ status: "received", round: 1 });
		expect(teamOf(game, SUB)).toBe("shoal");
		const held = limitsOf(game, "forge");
		answer(game, { answer: "reject" });
		const free = limitsOf(game, "forge");
		expect(held.transfers).toBe(free.transfers - 1_000);
		expect(held.wages).toBe(free.wages - salary);
	});

	it("sells him if he agrees, and both clubs move the money", () => {
		const { game, salary } = wanted();
		const before = { shoal: left(game, "shoal"), forge: left(game, "forge") };
		expect(answersIn(answer(game, { answer: "sell" }))).toEqual([
			{ by: "club", answer: "accept" },
			{ by: "player", answer: "accept" },
		]);
		expect(teamOf(game, SUB)).toBe("forge");
		expect(contractIn(game, SUB)?.salary).toBe(salary);
		expect(left(game, "shoal")).toBe(before.shoal + 1_000);
		expect(left(game, "forge")).toBe(before.forge - 1_000);
	});

	it("a sale he wants more for goes on with what he asks", () => {
		const game = marketCareer();
		const ask = answersIn(offerBy(game, low)).at(-1)?.ask;
		const facts = answer(game, { answer: "sell" });
		expect(answersIn(facts)).toEqual([
			{ by: "club", answer: "accept" },
			{ by: "player", answer: "counter", ask },
			{ by: "player", answer: "accept" },
		]);
		expect(facts).toContainEqual(
			expect.objectContaining({
				type: "market.offerMade",
				round: 2,
				salary: ask,
				// The club says why it goes on, on its new terms.
				decision: expect.objectContaining({
					points: expect.objectContaining({ need: 5 }),
				}),
			}),
		);
		expect(teamOf(game, SUB)).toBe("forge");
	});

	it("a raise the club cannot pay is not offered", () => {
		const game = marketCareer();
		const ask = answersIn(offerBy(game, low)).at(-1)?.ask ?? 0;
		// One dollar short of the raise.
		const raise = ask - low.salary;
		spend(game, "forge", limitsOf(game, "forge").wages - raise + 1);
		expect(answersIn(answer(game, { answer: "sell" }))).toEqual([
			{ by: "club", answer: "accept" },
			{ by: "player", answer: "counter", ask },
		]);
		expect(teamOf(game, SUB)).toBe("shoal");
	});

	it("ends the other offers for him, whose money is free again", () => {
		for (const close of ["sell", "renew"]) {
			const { game, salary } = wanted();
			const before = limitsOf(game, "breakwater");
			offerBy(game, { ...low, from: "breakwater", salary: 2 * salary });
			expect(limitsOf(game, "breakwater")).not.toEqual(before);
			const facts =
				close === "sell"
					? answer(game, { answer: "sell" })
					: renewed(game, salary);
			const expired = facts.filter((fact) => fact.answer === "expired");
			expect(expired).toMatchObject(
				close === "sell"
					? [{ offerId: "market-2026-0-breakwater-shoal-sub" }]
					: [{ by: "club" }, { by: "club" }],
			);
			expect(careerOf(game).market.negotiations).toHaveLength(1);
			expect(limitsOf(game, "breakwater")).toEqual(before);
		}
	});

	it("negotiating a fee it can pay closes it at that fee", () => {
		const asked = price();
		const { game } = wanted();
		const before = left(game, "shoal");
		const facts = answer(game, { answer: "negotiate", fee: asked });
		expect(answersIn(facts)).toEqual([
			{ by: "club", answer: "counter", ask: asked },
			{ by: "club", answer: "accept" },
			{ by: "player", answer: "accept" },
		]);
		expect(left(game, "shoal")).toBe(before + asked);
	});

	it("above his price, the club comes back with the most it pays", () => {
		const asked = price();
		const { game } = wanted();
		const facts = answer(game, { answer: "negotiate", fee: asked + 1 });
		expect(facts).toContainEqual(
			expect.objectContaining({
				type: "market.offerMade",
				round: 2,
				fee: asked,
				decision: expect.objectContaining({
					points: expect.objectContaining({ need: 5 }),
				}),
			}),
		);
		expect(offered(game)).toMatchObject({
			round: 2,
			status: "received",
			fee: asked,
		});
		answer(game, { answer: "negotiate", fee: asked + 1 });
		// The third round is a yes or a no (P3).
		expect(offered(game)?.round).toBe(3);
		expect(refuse(game, { answer: "negotiate", fee: asked + 1 })).toEqual(
			wrong,
		);
		expect(refuse(game, { answer: "sell" })).toMatchObject({ ok: true });
	});

	it("short of his price, it comes back with all it has", () => {
		const asked = price();
		const { game } = wanted();
		const has = asked - 1_000;
		// It has spent the rest; its offer still holds 1,000.
		game.move({
			type: "finance.moved",
			team: "forge",
			kind: "release",
			amount: limitsOf(game, "forge").transfers + 1_000 - has,
			player: "forge-sub",
		});
		answer(game, { answer: "negotiate", fee: asked });
		expect(offered(game)).toMatchObject({
			round: 2,
			status: "received",
			fee: has,
		});
		// With nothing more to add, its offer stands.
		answer(game, { answer: "negotiate", fee: asked });
		expect(offered(game)).toMatchObject({ round: 3, fee: has });
	});

	it("is not made again while it waits for the user", () => {
		const { game, salary } = wanted();
		const before = offered(game);
		expect(() => offerBy(game, { ...low, fee: 2_000, salary })).toThrow(
			"wrong-action",
		);
		expect(offered(game)).toEqual(before);
	});

	it("cannot ask for less than the offer, or answer what does not wait", () => {
		const { game } = wanted();
		expect(refuse(game, { answer: "negotiate", fee: 1_000 })).toEqual(wrong);
		answer(game, { answer: "reject" });
		expect(offered(game)?.status).toBe("over");
		expect(refuse(game, { answer: "sell" })).toEqual(wrong);
		expect(
			game.attempt("market.answer", {
				offerId: "market-2026-0-forge-nobody",
				answer: "sell",
			}),
		).toEqual(wrong);
	});
});

describe("refusing an offer he wanted (N4)", () => {
	const askToStay = (game: MarketGame) => {
		const facts = game.send("market.offer", {
			player: SUB,
			fee: 0,
			salary: 20_000,
			years: 2,
		});
		return answersIn(facts).at(-1)?.ask ?? 0;
	};

	it("makes him harder to renew, until he does", () => {
		const { game } = wanted();
		const calm = game.session();
		const before = askToStay(game);
		game.restore(calm);
		answer(game, { answer: "reject" });
		expect(careerOf(game).market.unsettled).toEqual([SUB]);
		const after = askToStay(game);
		expect(after).toBeGreaterThan(before);
		game.send("market.offer", {
			player: SUB,
			fee: 0,
			salary: after,
			years: 2,
		});
		expect(contractIn(game, SUB)?.salary).toBe(after);
		expect(careerOf(game).market.unsettled).toEqual([]);
	});

	it("does not trouble a loyal player, nor one who did not want it", () => {
		const { game } = wanted({ personality: "loyal" });
		answer(game, { answer: "reject" });
		expect(careerOf(game).market.unsettled).toEqual([]);
		const other = marketCareer();
		offerBy(other, low);
		answer(other, { answer: "reject" });
		expect(careerOf(other).market.unsettled).toEqual([]);
	});
});

describe("an AI club that refuses an offer its player wanted (N4, #1763)", () => {
	/** Shoal insists on a fee that Breakwater never takes. */
	function insist(
		game: MarketGame,
		{ player, salary }: { player: string; salary: number },
	) {
		enrich(game, "shoal");
		const offer = { player, fee: 1_000, salary, years: 2 };
		const facts = [1, 2, 3].flatMap(() => game.send("market.offer", offer));
		expect(answersIn(facts).at(-1)).toEqual({ by: "club", answer: "reject" });
		return facts;
	}
	const requestsOf = (game: MarketGame, id: string) =>
		careerOf(game)
			.market.requests.filter(({ player }) => player === id)
			.map(({ kind, status }) => [kind, status]);

	it("hears him ask to leave at once, and puts a substitute up for sale", () => {
		const game = marketCareer();
		const facts = insist(game, { player: "breakwater-sub", salary: 900_000 });
		expect(careerOf(game).market.unsettled).toEqual(["breakwater-sub"]);
		expect(requestsOf(game, "breakwater-sub")).toEqual([["leave", "met"]]);
		expect(facts).toContainEqual(
			expect.objectContaining({
				type: "market.listed",
				player: "breakwater-sub",
			}),
		);
		// What he asks his club is none of the user's business.
		expect(facts.map(({ type }) => type)).not.toContain("player.requested");
	});

	it("keeps an unsettled starter, who asks once", () => {
		const game = marketCareer();
		// A Buyer would let him go.
		change(game, {
			managers: careerOf(game).managers.map((manager) => ({
				...manager,
				profile: "steady" as const,
			})),
		});
		insist(game, { player: "breakwater-top", salary: 3_000_000 });
		expect(requestsOf(game, "breakwater-top")).toEqual([["leave", "refused"]]);
		const { treatment } = careerOf(game).market;
		game.send("market.offer", {
			player: "sunspoke-sub",
			fee: 1_000,
			salary: 20_000,
			years: 2,
		});
		expect(requestsOf(game, "breakwater-top")).toEqual([["leave", "refused"]]);
		expect(careerOf(game).market.treatment).toEqual(treatment);
	});

	it("does not trouble a loyal player, nor one who did not want it", () => {
		const loyal = marketCareer({ personality: "loyal" });
		insist(loyal, { player: "breakwater-sub", salary: 900_000 });
		expect(careerOf(loyal).market.unsettled).toEqual([]);
		const poor = marketCareer();
		insist(poor, { player: "breakwater-sub", salary: 20_000 });
		expect(careerOf(poor).market.unsettled).toEqual([]);
	});
});

describe("an offer that pays the clause (N2)", () => {
	function clausePaid() {
		const probe = marketCareer();
		const salary = answersIn(offerBy(probe, low)).at(-1)?.ask ?? 0;
		const game = marketCareer();
		sign(game, SUB, { buyout: 2_000 });
		offerBy(game, { ...low, fee: 9_000, salary });
		expect(offered(game)).toMatchObject({ kind: "buyout", fee: 2_000 });
		return game;
	}

	it("cannot be refused, negotiated or dodged with a renewal", () => {
		const game = clausePaid();
		expect(refuse(game, { answer: "reject" })).toEqual(wrong);
		expect(refuse(game, { answer: "negotiate", fee: 3_000 })).toEqual(wrong);
		expect(
			game.attempt("market.offer", {
				player: SUB,
				fee: 0,
				salary: 900_000,
				years: 3,
			}),
		).toEqual(wrong);
	});

	it("without an answer, the player decides on the next market day", () => {
		const game = clausePaid();
		for (let days = 0; teamOf(game, SUB) === "shoal"; days++) {
			expect(days).toBeLessThan(20);
			playDay(game);
		}
		expect(teamOf(game, SUB)).toBe("forge");
	});
});

describe("when the window closes or the club changes hands", () => {
	/** Plays on until the offer is gone, and returns the answers. */
	function ignored(game: MarketGame) {
		const facts = [];
		while (offered(game)) {
			expect(facts.length).toBeLessThan(5_000);
			facts.push(...playDay(game));
		}
		return answersIn(facts);
	}

	it("an offer left without an answer expires, and he takes it as a no (N4)", () => {
		const { game } = wanted();
		expect(ignored(game)).toEqual([{ by: "club", answer: "expired" }]);
		expect(teamOf(game, SUB)).toBe("shoal");
		expect(careerOf(game).market.unsettled).toEqual([SUB]);
	});

	it("one he did not want, or a loyal player's, leaves him as he was", () => {
		const unwanted = marketCareer();
		offerBy(unwanted, low);
		const { game: loyal } = wanted({ personality: "loyal" });
		for (const game of [unwanted, loyal]) {
			expect(ignored(game)).toEqual([{ by: "club", answer: "expired" }]);
			expect(careerOf(game).market.unsettled).toEqual([]);
		}
	});

	it("the AI answers those of the club the user left", () => {
		const { game } = wanted({}, price());
		change(game, { team: "breakwater" });
		expect(refuse(game, { answer: "sell" })).toEqual(wrong);
		for (let days = 0; teamOf(game, SUB) === "shoal"; days++) {
			expect(days).toBeLessThan(20);
			playDay(game);
		}
		expect(teamOf(game, SUB)).toBe("forge");
	});
});
