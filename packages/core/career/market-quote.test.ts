import { beforeEach, describe, expect, it } from "vitest";
import { careerCore } from "./career.fixtures";
import {
	careerOf,
	change,
	contractIn,
	type MarketGame,
	marketCareer,
	sign,
} from "./market.fixtures";
import { clubOverview, quoteOf } from "./market-views.fixtures";
import { signStaff, staffMarket } from "./staff-market.fixtures";

// Plan 17, market screen, Q6 and Q7 (#1881): what an offer would leave the
// club with. `market-quote-invariants.test.ts` compares it with the command.

const SUB = "shoal-sub";
const terms = { player: SUB, fee: 0, salary: 300_000, years: 2 };
const refusal = (code: string, params = {}) => ({ code, params });

let game: MarketGame;
beforeEach(() => {
	game = marketCareer({ free: true });
});

describe("the last dollar (Q6)", () => {
	it("fits in the wages, and one more does not", () => {
		const { wages } = clubOverview(game).limits;
		const fits = quoteOf(game, { ...terms, salary: wages });
		expect(fits).toMatchObject({
			refusal: null,
			offer: { kind: "sign", round: 1, limits: { wages: 0 } },
		});
		expect(quoteOf(game, { ...terms, salary: wages + 1 })).toMatchObject({
			refusal: refusal("over-wage-cap", { by: 1 }),
			offer: { limits: { wages: -1 } },
		});
	});

	it("fits in the transfers, and one more does not", () => {
		sign(game, "shoal-mid", { buyout: 100_000_000 });
		const { transfers } = clubOverview(game).limits;
		const offer = { ...terms, player: "shoal-mid" };
		expect(quoteOf(game, { ...offer, fee: transfers })).toMatchObject({
			refusal: null,
			offer: { kind: "transfer", fee: transfers, limits: { transfers: 0 } },
		});
		expect(quoteOf(game, { ...offer, fee: transfers + 1 })).toMatchObject({
			refusal: refusal("over-budget", { by: 1 }),
			offer: { limits: { transfers: -1 } },
		});
	});
});

it("a renewal only adds what the new wage does, and takes no place", () => {
	const { limits } = clubOverview(game);
	const { salary = 0 } = contractIn(game, "forge-mid") ?? {};
	const offer = { player: "forge-mid", fee: 0, salary: salary + 10, years: 3 };
	expect(quoteOf(game, offer).offer).toMatchObject({
		kind: "renew",
		replaces: null,
		limits: { ...limits, wages: limits.wages - 10 },
	});
});

it("refuses a renewal that adds nothing to a contract that ends (R1)", () => {
	const staffed = staffMarket();
	sign(staffed, "forge-mid", { untilSeason: 2026 });
	signStaff(staffed, "ana", { untilSeason: 2026 });
	for (const person of [{ player: "forge-mid", fee: 0 }, { staff: "ana" }]) {
		const quoted = (years: number) =>
			quoteOf(staffed, { ...person, salary: 20_000, years }).refusal;
		expect(quoted(1)).toEqual(refusal("invalid-command", { path: "years" }));
		expect(quoted(2)).toBeNull();
	}
});

it("pays the clause and nothing more", () => {
	const player = "shoal-mid";
	sign(game, player, { buyout: 1_000 });
	expect(quoteOf(game, { ...terms, player, fee: 5_000 }).offer).toMatchObject({
		kind: "buyout",
		fee: 1_000,
	});
});

it("says nothing of an offer nobody can make", () => {
	expect(quoteOf(game, { ...terms, player: "nobody" })).toEqual({
		refusal: refusal("wrong-action"),
		offer: null,
	});
	expect(quoteOf(careerCore(), terms)).toEqual({
		refusal: refusal("wrong-action"),
		offer: null,
	});
	change(game, { ended: "unemployed" });
	expect(quoteOf(game, terms)).toEqual({
		refusal: refusal("career-ended"),
		offer: null,
	});
});

it("names who loses the post offered to someone of the staff", () => {
	const staffed = staffMarket();
	const offer = { staff: "lou", salary: 100_000, years: 1 };
	const replaces = (post: object) =>
		quoteOf(staffed, { ...offer, post }).offer?.replaces;
	expect(replaces({ role: "headCoach" })).toBe("ana");
	expect(replaces({ role: "analyst", slot: 0 })).toBe("cy");
	expect(replaces({ role: "analyst", slot: 1 })).toBeNull();
	expect(replaces({ role: "psychologist" })).toBeNull();
	const own = { staff: "ana", salary: 100_000, years: 3 };
	expect(quoteOf(staffed, own).offer).toMatchObject({
		kind: "renew",
		replaces: null,
	});
});

describe("what it leaves alone (Q7)", () => {
	it("changes nothing, however many times it is asked", () => {
		const twin = marketCareer({ free: true });
		const before = game.session();
		const saved = JSON.stringify(before.state.career?.market);
		const first = quoteOf(game, terms);
		for (let i = 0; i < 100; i++) expect(quoteOf(game, terms)).toEqual(first);
		expect(game.session()).toBe(before);
		expect(JSON.stringify(careerOf(game).market)).toBe(saved);
		expect(game.send("market.offer", terms)).toEqual(
			twin.send("market.offer", terms),
		);
	});

	it("is the same whatever the player thinks of it", () => {
		const offer = { player: "forge-mid", fee: 0, salary: 20_000, years: 3 };
		const calm = quoteOf(game, offer);
		change(game, {
			market: {
				...careerOf(game).market,
				unsettled: ["forge-mid" as never],
			},
		});
		expect(quoteOf(game, offer)).toEqual(calm);
		const loyal = marketCareer({ free: true, personality: "loyal" });
		expect(quoteOf(loyal, offer)).toEqual(calm);
	});
});
