import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
	careerOf,
	change,
	enrich,
	lastDay,
	type MarketGame,
	marketCareer,
	marketOf,
	negotiationOf,
	offerBy,
	sign,
	teamOf,
} from "./market.fixtures";
import { completeSquads } from "./market-ai";
import { departureRefusal } from "./market-imports";
import {
	importsIn,
	type MarketPlayer,
	playerIn,
	startersOf,
} from "./market-people";
import { startAbroad } from "./market-players.fixtures";
import { playMarket } from "./market-rounds";
import { clubOverview, quoteOf } from "./market-views.fixtures";

// Plan 17, D6 and plan 52, F3 (#1619): two imports among the five starters, for
// the user's club and the AI's. Substitutes take no slot.

const tooMany = {
	code: "league-rule",
	params: { rule: "importSlots", by: 1 },
};
let game: MarketGame;
let opened: ReturnType<MarketGame["session"]>;
beforeAll(() => {
	game = marketCareer({ answers: true });
	enrich(game, "forge", "shoal", "breakwater", "sunspoke");
	opened = game.session();
});
beforeEach(() => game.restore(opened));

const release = (...ids: string[]) =>
	game.move(
		...ids.map((player) => ({
			type: "contract.released",
			player,
			team: player.slice(0, player.indexOf("-")),
		})),
	);

const abroad = (...ids: string[]) => startAbroad(game, ...ids);
const offerTo = (player: string) => ({
	player,
	fee: 0,
	salary: 900_000,
	years: 2,
});
const market = () => change(game, playMarket(careerOf(game), 5, true).career);

it("a third import who would start is refused, and the quote says so", () => {
	release("shoal-top", "forge-top", "forge-sub");
	abroad("forge-mid", "forge-bot", "shoal-top");
	expect(clubOverview(game).imports).toEqual({ starters: 2, max: 2 });
	expect(quoteOf(game, offerTo("shoal-top")).refusal).toEqual(tooMany);
	expect(game.attempt("market.offer", offerTo("shoal-top"))).toEqual({
		ok: false,
		error: tooMany,
	});
});

it("none is taken by a substitute, nor another by whoever replaces an import", () => {
	release("shoal-top");
	abroad("forge-mid", "forge-bot", "shoal-top");
	expect(quoteOf(game, offerTo("shoal-top")).refusal).toBeNull();
	// Without its starter, he would play instead of Forge's substitute.
	release("forge-top");
	expect(quoteOf(game, offerTo("shoal-top")).refusal).toEqual(tooMany);
	game.restore(opened);
	release("shoal-top", "forge-top");
	abroad("forge-mid", "forge-sub", "shoal-top");
	expect(quoteOf(game, offerTo("shoal-top")).refusal).toBeNull();
});

it("a renewal takes no other slot", () => {
	abroad("forge-mid", "forge-bot", "forge-support");
	const renewal = { ...offerTo("forge-mid"), years: 3 };
	expect(quoteOf(game, renewal).refusal).toBeNull();
});

it("a free agent does not sign once the slots are taken", () => {
	release("shoal-top", "forge-top", "forge-sub");
	abroad("forge-mid", "shoal-top");
	game.send("market.offer", offerTo("shoal-top"));
	expect(negotiationOf(game, "shoal-top")?.status).toBe("interested");
	abroad("forge-mid", "shoal-top", "forge-bot");
	market();
	expect(teamOf(game, "shoal-top")).toBeNull();
});

it("F3: an AI club signs whoever takes no third slot", () => {
	// Breakwater's is the better one, but Shoal already has two imports.
	release("shoal-top", "shoal-sub", "breakwater-sub");
	abroad("shoal-mid", "shoal-bot", "breakwater-sub");
	market();
	expect(teamOf(game, "breakwater-sub")).toBeNull();
	expect(importsIn(marketOf(game), "shoal")).toBe(2);
	expect(startersOf(marketOf(game), "shoal")).toHaveLength(5);
});

it("M2: with only imports left, a club passes its slots on its last day, not before", () => {
	release("shoal-top", "shoal-sub", "breakwater-sub");
	abroad("shoal-mid", "shoal-bot", "shoal-top", "shoal-sub");
	abroad("breakwater-sub", "breakwater-top", "sunspoke-sub", "sunspoke-top");
	const before = playMarket(careerOf(game), 4, true).career;
	const signed = () => startersOf(marketOf(game), "shoal").length;
	change(game, before);
	expect(signed()).toBe(4);
	change(game, playMarket(before, 5, true).career);
	expect(signed()).toBe(5);
	expect(importsIn(marketOf(game), "shoal")).toBe(3);
});

it("F3: no AI club takes a starter whose place goes to a third import", () => {
	release("shoal-top", "shoal-sub");
	abroad("breakwater-mid", "breakwater-bot", "breakwater-sub");
	abroad("sunspoke-top", "sunspoke-sub");
	abroad("shoal-top", "shoal-sub", "shoal-mid", "shoal-bot");
	// Shoal needs a local top: Breakwater's is the only one, but he starts.
	market();
	expect(teamOf(game, "breakwater-top")).toBe("breakwater");
	expect(importsIn(marketOf(game), "breakwater")).toBe(2);
});

it.each([
	{ abroads: ["mid", "bot", "sub"], tooMany: true },
	{ abroads: ["mid", "sub"], tooMany: false },
	{ abroads: ["mid", "bot"], tooMany: false },
	{ abroads: ["mid", "bot", "jungle"], tooMany: false, role: "jungle" },
])(
	"with $abroads from abroad, a starter leaves too many: $tooMany",
	({ abroads, tooMany, role = "top" }) => {
		abroad(...abroads.map((slot) => `breakwater-${slot}`));
		const state = marketOf(game);
		const player = playerIn(state, `breakwater-${role}` as MarketPlayer["id"]);
		expect(player && departureRefusal(state, player) !== null).toBe(tooMany);
	},
);

it("F3: on its last day, a club still signs whoever takes no third slot first", () => {
	release("shoal-top", "shoal-sub", "breakwater-sub");
	abroad("shoal-mid", "shoal-bot", "breakwater-sub");
	const { career } = completeSquads(careerOf(game), lastDay(game));
	change(game, career);
	expect(teamOf(game, "breakwater-sub")).toBeNull();
	expect(importsIn(marketOf(game), "shoal")).toBe(2);
	expect(startersOf(marketOf(game), "shoal")).toHaveLength(5);
});

describe("a starter does not leave his place to a third import (D6)", () => {
	const third = {
		ok: false,
		error: {
			code: "league-rule",
			params: { rule: "importSlots", by: 1 },
		},
	};
	beforeEach(() => abroad("forge-mid", "forge-bot", "forge-sub"));

	it("released", () => {
		const release = (player: string) =>
			game.attempt("contract.release", { player });
		expect(release("forge-top")).toEqual(third);
		// Whoever does not start leaves everything as it is.
		expect(release("forge-sub")).toMatchObject({ ok: true });
	});

	it("nor sold, but a paid clause takes him", () => {
		const offer = (fee: number) => {
			offerBy(game, {
				...offerTo("forge-top"),
				player: "forge-top" as MarketPlayer["id"],
				from: "shoal",
				fee,
			});
			const offerId = negotiationOf(game, "forge-top", "shoal")?.offerId;
			return game.attempt("market.answer", { offerId, answer: "sell" });
		};
		sign(game, "forge-top", { buyout: 900_000 });
		expect(offer(500_000)).toEqual(third);
		game.restore(opened);
		abroad("forge-mid", "forge-bot", "forge-sub");
		sign(game, "forge-top", { buyout: 900_000 });
		expect(offer(900_000)).toMatchObject({ ok: true });
	});
});

describe("a club already over its slots", () => {
	// As a paid clause can leave the user's: three imports start.
	const over = () =>
		abroad("forge-mid", "forge-bot", "forge-top", "forge-sub", "shoal-top");

	it("lets an import go whose substitute is another", () => {
		over();
		expect(
			game.attempt("contract.release", { player: "forge-top" }),
		).toMatchObject({ ok: true });
	});

	it("signs an import who starts instead of another", () => {
		release("shoal-top", "forge-top");
		over();
		expect(importsIn(marketOf(game), "forge")).toBe(3);
		expect(quoteOf(game, offerTo("shoal-top")).refusal).toBeNull();
	});
});
