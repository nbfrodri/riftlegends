import {
	marketFacts,
	type PlayerContract,
	staffId,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Fact, reread } from "./career.fixtures";
import { toNextSeries } from "./continue.fixtures";
import {
	buy,
	careerOf,
	change,
	contractIn,
	enrich,
	limitsOf,
	type MarketGame,
	marketCareer,
	marketOf,
	negotiationOf,
	offerBy,
	onDay,
	sign,
	spend,
	teamOf,
} from "./market.fixtures";
import { signLastResort } from "./market-last-resort";
import { setLevels, startAbroad } from "./market-players.fixtures";
import { playMarket } from "./market-rounds";
import { squadsOf } from "./market-squads";
import { shortClubs } from "./market-years.fixtures";

// Plan 17, M2 and W5 (#1742): on its last day to sign, an AI club without
// someone in a position takes whoever is left, whatever he says and it can pay.
// The window of this league closes on day 4 and each club has two tops.

type Id = PlayerContract["player"];
const CLOSES = 4;
const TOPS = ["forge", "shoal", "breakwater", "sunspoke"].flatMap((team) => [
	`${team}-top`,
	`${team}-sub`,
]);
let game: MarketGame;
let opened: ReturnType<MarketGame["session"]>;
beforeAll(() => {
	game = marketCareer();
	enrich(game, "forge", "shoal", "breakwater", "sunspoke");
	opened = game.session();
});
beforeEach(() => game.restore(opened));

/** Out of the career's clubs, as if they no longer played. */
const leave = (...ids: string[]) =>
	game.move(
		...ids.map((player) => ({
			type: "market.transferred",
			player,
			from: teamOf(game, player) ?? null,
			to: "nightjar",
			fee: 0,
		})),
	);
const release = (...ids: string[]) =>
	game.move(
		...ids.map((player) => ({
			type: "contract.released",
			player,
			team: teamOf(game, player),
		})),
	);
/** As if they had already changed club this season. */
const settle = (...ids: string[]) => {
	const { market } = careerOf(game);
	const joined = Object.fromEntries(ids.map((id) => [id, 2026]));
	change(game, { market: { ...market, joined } });
};
/** The market up to and including `day`. */
function marketThrough(day: number): readonly Fact[] {
	const { career, facts } = playMarket(careerOf(game), day + 1);
	change(game, career);
	return facts;
}
/** Plays the next day with series, whose games need every club's five. */
const playNext = () => {
	toNextSeries(game);
	const { day } = game.query("season.overview", {});
	return game.attempt("season.playDay", { day: day as number });
};

describe("a club without anyone left who would come", () => {
	it("signs the best free one for the minimum, and says it was the last resort", () => {
		release("shoal-top", "shoal-sub", "breakwater-sub");
		settle(...TOPS);
		const facts = marketThrough(CLOSES);
		for (const fact of facts)
			marketFacts.schema.parse({ ...fact, position: 0 });
		// 77 for Breakwater's against 72 for either of its own.
		expect(facts).toMatchObject([
			{
				type: "market.offerMade",
				from: "shoal",
				to: null,
				player: "breakwater-sub",
				kind: "sign",
				fee: 0,
				years: 1,
				decision: { points: { lastResort: expect.any(Number) } },
			},
			{ type: "market.offerAnswered", by: "player", answer: "accept" },
			{
				type: "market.transferred",
				day: CLOSES,
				player: "breakwater-sub",
				from: null,
				to: "shoal",
			},
		]);
		expect(contractIn(game, "breakwater-sub")).toMatchObject({
			salary: facts[0]?.salary,
			untilSeason: 2026,
		});
		expect(() => reread(game.session().state)).not.toThrow();
		expect(shortClubs(game)).toEqual([]);
	});

	it("does so without the money for him", () => {
		release("shoal-top", "shoal-sub");
		settle(...TOPS);
		spend(game, "shoal", limitsOf(game, "shoal").wages + 1);
		marketThrough(CLOSES);
		expect(shortClubs(game)).toEqual([]);
	});

	it("takes another club's substitute if nobody is free, for what it has", () => {
		leave("shoal-top", "shoal-sub");
		settle(...TOPS);
		const { transfers } = limitsOf(game, "shoal");
		for (const id of TOPS) sign(game, id, { buyout: transfers + 1 });
		const facts = marketThrough(CLOSES);
		const deal = facts.find(({ type }) => type === "market.transferred");
		expect(deal?.from).toMatch(/breakwater|sunspoke/);
		expect(deal?.to).toBe("shoal");
		expect(limitsOf(game, "shoal").transfers).toBeGreaterThanOrEqual(0);
		expect(shortClubs(game)).toEqual([]);
	});

	it("waits for its last day", () => {
		release("shoal-top", "shoal-sub");
		settle(...TOPS);
		marketThrough(CLOSES - 1);
		expect(shortClubs(game)).toEqual(["shoal"]);
	});

	it("also once its window has closed, as the club the user leaves", () => {
		onDay(game, CLOSES + 1);
		release("shoal-top", "shoal-sub");
		marketThrough(CLOSES + 1);
		expect(shortClubs(game)).toEqual([]);
	});
});

describe("whoever is left comes in this order", () => {
	const signed = () => {
		const { career } = signLastResort(marketOf(game), "shoal", "top");
		change(game, career);
		return TOPS.filter((id) => teamOf(game, id) === "shoal");
	};

	it("a substitute, however good the starter of his club is", () => {
		leave("shoal-top", "shoal-sub");
		setLevels(game, { "breakwater-top": 95, "sunspoke-top": 94 });
		expect(signed()).toEqual(["breakwater-sub"]);
	});

	it("a free player before a better substitute", () => {
		leave("shoal-top");
		release("shoal-sub");
		setLevels(game, { "shoal-sub": 40 });
		expect(signed()).toEqual(["shoal-sub"]);
	});

	it("whoever takes no import slot too many before a better one", () => {
		release("shoal-top", "shoal-sub", "breakwater-sub");
		startAbroad(game, "shoal-mid", "shoal-bot", "breakwater-sub", "shoal-top");
		setLevels(game, { "shoal-sub": 40 });
		expect(signed()).toEqual(["shoal-sub"]);
	});
});

it("whoever works as staff does not count as someone left", () => {
	leave("shoal-top", "shoal-sub");
	for (const id of TOPS) sign(game, id, { buyout: 1_000 });
	release("sunspoke-sub");
	const { contracts } = careerOf(game);
	const hired: (typeof contracts)[number] = {
		staff: staffId.parse("sunspoke-sub"),
		salary: 20_000,
		untilSeason: 2027,
		estimated: [],
	};
	change(game, { contracts: [...contracts, hired] });
	// The clubs read who can play anew.
	onDay(game, 0);
	expect(buy(game, "breakwater-sub", "clause")).toEqual({
		code: "roster-minimum",
		params: { role: "top" },
	});
});

it("a club out of rounds with the last ones it could sign still plays", () => {
	leave("shoal-top", "shoal-sub");
	for (const id of TOPS) sign(game, id, { buyout: 1_000 });
	for (const player of ["breakwater-top", "breakwater-sub"] as Id[])
		for (const round of [0, 1, 2])
			offerBy(game, {
				from: "shoal",
				player,
				fee: 1_000,
				salary: 60_000 + round,
				years: 2,
			});
	expect(negotiationOf(game, "breakwater-sub", "shoal")?.status).toBe("over");
	expect(buy(game, "sunspoke-sub", "clause")).toBeNull();
	buy(game, "sunspoke-top", "clause");
	expect(playNext()).toMatchObject({ ok: true });
	expect(shortClubs(game)).toEqual([]);
});

it("the user cannot keep more players than leave one for each club", () => {
	// Six tops left for four clubs: with four, the user leaves two for three.
	leave("shoal-top", "shoal-sub");
	for (const id of TOPS) sign(game, id, { buyout: 1_000 });
	expect(buy(game, "sunspoke-sub", "clause")).toBeNull();
	const refused = { code: "roster-minimum", params: { role: "top" } };
	expect(buy(game, "breakwater-sub", "clause")).toEqual(refused);
	// Whoever they release counts again.
	game.send("contract.release", { player: "sunspoke-sub" });
	expect(buy(game, "breakwater-sub", "clause")).toBeNull();
});

const step = fc.record({
	do: fc.constantFrom(
		...(["clause", "price", "clause", "release", "release", "list"] as const),
	),
	pick: fc.nat({ max: 200 }),
	wait: fc.constantFrom(0, 0, 0, 1),
});

it("W5: whatever the user signs, lists and releases, every day can be played", {
	timeout: 60_000,
}, async () => {
	const done = { bought: 0, released: 0, lastResort: 0 };
	const tell = (facts: readonly Fact[]) => {
		for (const { decision } of facts)
			if (JSON.stringify(decision ?? {}).includes("lastResort"))
				done.lastResort++;
	};
	await fc.assert(
		fc.property(
			// Three can go and still leave one for each club.
			fc.subarray(TOPS.slice(2), { maxLength: 3 }),
			fc.subarray(TOPS.slice(2)),
			fc.array(step, { minLength: 1, maxLength: 25 }),
			(gone, settled, steps) => {
				game.restore(opened);
				leave(...gone);
				settle(...settled);
				for (const { do: what, pick, wait } of steps) {
					const { day } = marketOf(game);
					if (wait && day < CLOSES) {
						tell(marketThrough(day));
						onDay(game, day + 1);
					}
					const isOwn = what === "release" || what === "list";
					const tops = (
						squadsOf(marketOf(game)).byRole.get("top") ?? []
					).filter(
						({ team }) => (team === "forge") === isOwn && team !== "nightjar",
					);
					const player = tops[pick % (tops.length || 1)]?.id;
					if (!player) continue;
					if (what === "release") {
						if (game.attempt("contract.release", { player }).ok)
							done.released++;
					} else if (what === "list")
						game.attempt("market.setListed", { player, listed: true });
					else if (!buy(game, player, what)) done.bought++;
				}
				tell(marketThrough(CLOSES));
				expect(shortClubs(game)).toEqual([]);
				expect(playNext()).toMatchObject({ ok: true });
			},
		),
		{
			numRuns: 60,
			// Shoal without a top and nobody willing to move: always a last resort,
			// which the random ones miss in 3 of every 200 runs.
			examples: [
				[
					["shoal-top", "shoal-sub"],
					TOPS.slice(2),
					[{ do: "list", pick: 0, wait: 0 }],
				],
			],
		},
	);
	for (const times of Object.values(done)) expect(times).toBeGreaterThan(0);
});
