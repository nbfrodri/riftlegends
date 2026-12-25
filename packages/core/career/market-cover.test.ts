import type { PlayerContract } from "@rift-legends/contracts";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
	careerOf,
	change,
	contractIn,
	enrich,
	limitsOf,
	type MarketGame,
	marketCareer,
	negotiationOf,
	offerBy,
	onDay,
	sign,
	teamOf,
} from "./market.fixtures";
import { playMarket } from "./market-rounds";
import { quoteOf } from "./market-views.fixtures";

// Plan 17, N2 and W5 (#1742): a club does not lose, by sale or by clause, the
// only one who plays a position when it has no time to replace him. The window
// of this league closes on day 4, and each club has two tops and one mid.

type Id = PlayerContract["player"];
const CLOSES = 4;
/** `team` would have nobody as `role`; `null` for one of the other clubs. */
const refused = (role: string, team: string | null = "shoal") => ({
	ok: false,
	error: { code: "roster-minimum", params: { role, ...(team && { team }) } },
});
let game: MarketGame;
let opened: ReturnType<MarketGame["session"]>;
beforeAll(() => {
	game = marketCareer({ answers: true });
	enrich(game, "forge", "shoal", "breakwater", "sunspoke");
	opened = game.session();
});
beforeEach(() => game.restore(opened));

/** An offer at his clause, which is cheap here. */
function clauseOf(id: string) {
	sign(game, id, { buyout: 1_000 });
	return { player: id, fee: 1_000, salary: 900_000, years: 2 };
}
const pay = (id: string) => game.attempt("market.offer", clauseOf(id));

describe("on the last day of its window", () => {
	beforeEach(() => onDay(game, CLOSES));

	it("a club keeps the last one of a position, clause paid or not", () => {
		expect(pay("shoal-sub")).toMatchObject({ ok: true });
		expect(teamOf(game, "shoal-sub")).toBe("forge");
		expect(pay("shoal-top")).toEqual(refused("top"));
		const sale = { ...clauseOf("shoal-mid"), fee: 999 };
		expect(game.attempt("market.offer", sale)).toEqual(refused("mid"));
	});

	it("Q6: and the quote says so", () => {
		expect(quoteOf(game, clauseOf("shoal-mid")).refusal).toEqual(
			refused("mid").error,
		);
	});

	it("so does the user's, whoever offers", () => {
		const { player, ...terms } = clauseOf("forge-mid");
		const offer = { from: "shoal", player: player as Id, ...terms };
		expect(() => offerBy(game, offer)).toThrow("roster-minimum");
	});

	it("not counting on who leaves by a clause already paid", () => {
		const paid = { from: "shoal", ...clauseOf("forge-top") };
		offerBy(game, { ...paid, player: "forge-top" as Id });
		expect(negotiationOf(game, "forge-top", "shoal")?.status).toBe("received");
		const second = { ...clauseOf("forge-sub"), from: "breakwater" };
		expect(() =>
			offerBy(game, { ...second, player: "forge-sub" as Id }),
		).toThrow("roster-minimum");
	});

	it("nor does the user sell the second of two they had offers for", () => {
		for (const id of ["forge-top", "forge-sub"]) {
			sign(game, id, { buyout: 900_000 });
			offerBy(game, {
				from: id === "forge-top" ? "shoal" : "breakwater",
				player: id as Id,
				fee: 500_000,
				salary: 900_000,
				years: 2,
			});
		}
		const answer = (id: string, from: string) =>
			game.attempt("market.answer", {
				offerId: negotiationOf(game, id, from)?.offerId,
				answer: "sell",
			});
		expect(answer("forge-top", "shoal")).toMatchObject({ ok: true });
		expect(teamOf(game, "forge-top")).toBe("shoal");
		expect(answer("forge-sub", "breakwater")).toEqual(refused("top", "forge"));
	});
});

describe("with days left in its window", () => {
	it("N2: a paid clause forces the exit, and the club signs another", () => {
		// The other clubs have a top to spare.
		expect(pay("shoal-sub")).toMatchObject({ ok: true });
		expect(pay("shoal-top")).toMatchObject({ ok: true });
		expect(teamOf(game, "shoal-top")).toBe("forge");
		const { career } = playMarket(careerOf(game), CLOSES + 1, true);
		change(game, career);
		expect(
			["breakwater", "sunspoke"].filter((club) =>
				["top", "sub"].some(
					(slot) => teamOf(game, `${club}-${slot}`) === "shoal",
				),
			),
		).toHaveLength(1);
	});

	it("not if nobody could replace him: there is no other mid to sign", () => {
		expect(pay("shoal-mid")).toEqual(refused("mid"));
		expect(contractIn(game, "shoal-mid")?.buyout).toBe(1_000);
	});
});

describe("a club keeps its only one if it could sign nobody else", () => {
	const SPARES = ["top", "sub"].flatMap((slot) => [
		`breakwater-${slot}`,
		`sunspoke-${slot}`,
	]);
	beforeEach(() => {
		expect(pay("shoal-sub")).toMatchObject({ ok: true });
	});

	it("by their clauses", () => {
		for (const id of SPARES) sign(game, id, { buyout: 900_000_000 });
		expect(pay("shoal-top")).toEqual(refused("top"));
		sign(game, "sunspoke-sub", { buyout: 1_000 });
		expect(pay("shoal-top")).toMatchObject({ ok: true });
	});

	it("by their salaries", () => {
		const { wages } = limitsOf(game, "shoal");
		for (const id of SPARES)
			sign(game, id, { buyout: 1_000, salary: wages + 1 });
		expect(pay("shoal-top")).toEqual(refused("top"));
	});

	it("or because they have already moved this season", () => {
		const { market } = careerOf(game);
		const joined = Object.fromEntries(SPARES.map((id) => [id, 2026]));
		change(game, { market: { ...market, joined } });
		expect(pay("shoal-top")).toEqual(refused("top"));
	});
});

it("a clause paid in time does not take him once he is the only one left", () => {
	const paid = { from: "shoal", ...clauseOf("forge-top") };
	offerBy(game, { ...paid, player: "forge-top" as Id });
	game.move({
		type: "market.transferred",
		player: "forge-sub",
		from: "forge",
		to: "sunspoke",
		fee: 0,
	});
	const { career } = playMarket(careerOf(game), CLOSES + 1, true);
	change(game, career);
	expect(teamOf(game, "forge-top")).toBe("forge");
});

describe("M2: the user leaves a top for each of the other clubs", () => {
	const gone = (player: string) => ({
		type: "market.transferred",
		player,
		from: "shoal",
		to: "nightjar",
		fee: 0,
	});
	// Shoal has nobody; Breakwater and Sunspoke have a top each to spare.
	beforeEach(() => game.move(gone("shoal-top"), gone("shoal-sub")));

	it("nobody takes the last one", () => {
		expect(pay("breakwater-sub")).toMatchObject({ ok: true });
		expect(pay("sunspoke-sub")).toEqual(refused("top", null));
	});

	it("nor one of the few left for more clubs than players", () => {
		// Sunspoke has nobody either: only Breakwater's substitute is left.
		for (const player of ["sunspoke-top", "sunspoke-sub"])
			game.move({ ...gone(player), from: "sunspoke" });
		expect(pay("breakwater-sub")).toEqual(refused("top", null));
		const bid = { ...clauseOf("breakwater-sub"), from: "shoal" };
		offerBy(game, { ...bid, player: "breakwater-sub" as Id });
		expect(teamOf(game, "breakwater-sub")).toBe("shoal");
	});

	it("nor the last free agent", () => {
		const free = (id: string) => ({ ...clauseOf(id), fee: 0 });
		const offer = (id: string) => game.attempt("market.offer", free(id));
		const release = (player: string, team: string) =>
			game.move({ type: "contract.released", player, team });
		release("breakwater-sub", "breakwater");
		expect(offer("breakwater-sub")).toMatchObject({ ok: true });
		game.move({
			type: "market.transferred",
			player: "sunspoke-sub",
			from: "sunspoke",
			to: "nightjar",
			fee: 0,
		});
		release("forge-sub", "forge");
		expect(offer("forge-sub")).toMatchObject({ ok: true });
		game.move({ ...gone("forge-sub"), from: null });
		expect(quoteOf(game, free("breakwater-sub")).refusal).toEqual(
			refused("top", null).error,
		);
	});
});
