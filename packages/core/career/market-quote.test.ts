import { DECISION_FACTORS } from "@rift-legends/contracts";
import { beforeEach, describe, expect, it } from "vitest";
import { idiv } from "../math/int";
import { careerCore } from "./career.fixtures";
import {
	careerOf,
	change,
	contractIn,
	type MarketGame,
	marketCareer,
	sign,
} from "./market.fixtures";
import {
	clubOverview,
	openingOf,
	opinionsOf,
	outlookOf,
	quoteOf,
} from "./market-views.fixtures";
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
		sign(game, "shoal-top", { buyout: 100_000_000 });
		const { transfers } = clubOverview(game).limits;
		const offer = { ...terms, player: "shoal-top" };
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

it("tells what other offers hold from what it would cost itself", () => {
	game.send("market.offer", terms);
	const other = { ...terms, player: "forge-mid", salary: 900_000 };
	const { limits } = quoteOf(game, other).offer ?? {};
	expect(limits).toMatchObject({
		reserved: { transfers: 0, wages: terms.salary, players: 1 },
		roster: { players: 6 },
	});
	expect(limits?.wageLimit.left).toBe(limits?.wages);
	// Its own last round holds nothing apart.
	expect(quoteOf(game, terms).offer?.limits).toMatchObject({
		reserved: { transfers: 0, wages: 0, players: 0 },
		roster: { players: 7 },
	});
});

it("a renewal only adds what the new wage does, and takes no place", () => {
	const { limits } = clubOverview(game);
	const { salary = 0 } = contractIn(game, "forge-mid") ?? {};
	const offer = { player: "forge-mid", fee: 0, salary: salary + 10, years: 3 };
	expect(quoteOf(game, offer).offer).toMatchObject({
		kind: "renew",
		replaces: null,
		limits: {
			...limits,
			wages: limits.wages - 10,
			wageLimit: { ...limits.wageLimit, left: limits.wages - 10 },
		},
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

describe("how he would see it", () => {
	const OWN = "forge-mid";
	const seen = (offer: object) => {
		const { reasons } = quoteOf(game, offer).offer ?? {};
		return Object.fromEntries(
			(reasons ?? []).map(({ factor, effect }) => [factor, effect]),
		);
	};
	const renewal = (terms: object) =>
		seen({ player: OWN, fee: 0, salary: 300_000, years: 2, ...terms });

	it("follows the salary, which changes nothing else", () => {
		const { usualSalary } = openingOf(game, OWN) ?? {};
		const { min = 0, max = 0 } = usualSalary ?? {};
		sign(game, OWN, { salary: min, untilSeason: 2027 });
		const less = renewal({ salary: idiv(min, 2) });
		const more = renewal({ salary: 2 * max });
		expect(less.money).toBe(-3);
		expect(more).toEqual({ ...less, money: 3 });
	});

	it("follows the years, by his age", () => {
		sign(game, OWN, { untilSeason: 2026 });
		const [two, three] = [renewal({ years: 2 }), renewal({ years: 3 })];
		const sense = outlookOf(game, OWN).prefers === "long" ? 1 : -1;
		expect(two.stability).toBe(sense * 2);
		expect(three.stability).toBe(sense * 2);
		expect(three).toMatchObject({ ambition: two.ambition, home: two.home });
	});

	it("only counts the value on screen, so its money is a guess", () => {
		const { reasons = [] } =
			quoteOf(game, { ...terms, player: OWN }).offer ?? {};
		expect(reasons?.map(({ factor }) => factor)).toEqual([...DECISION_FACTORS]);
		expect(reasons?.find(({ factor }) => factor === "money")).toMatchObject({
			estimated: true,
		});
	});

	it("is what he answers, but for the money", () => {
		const { reasons } = quoteOf(game, terms).offer ?? {};
		game.send("market.offer", terms);
		const told = opinionsOf(game, SUB).own?.opinion?.reasons;
		const others = (list: typeof told | typeof reasons) =>
			list
				?.filter(({ factor }) => factor !== "money")
				.map(({ factor, weight, effect }) => ({ factor, weight, effect }));
		expect(others(told)).toHaveLength(5);
		expect(others(reasons)).toEqual(others(told));
	});

	it("is nothing for the staff, who have no factors on screen", () => {
		const offer = { staff: "ana", salary: 100_000, years: 3 };
		expect(quoteOf(staffMarket(), offer).offer?.reasons).toBeNull();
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

	it("is the same however he took what came before", () => {
		const offer = { player: "forge-mid", fee: 0, salary: 20_000, years: 3 };
		const calm = quoteOf(game, offer);
		change(game, {
			market: {
				...careerOf(game).market,
				unsettled: ["forge-mid" as never],
			},
		});
		expect(quoteOf(game, offer)).toEqual(calm);
	});
});
