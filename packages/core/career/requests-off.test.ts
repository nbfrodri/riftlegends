import type { PlayerContract } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { type Fact, playToTheEnd } from "./career.fixtures";
import {
	answersIn,
	careerOf,
	change,
	contractIn,
	type MarketGame,
	marketCareer,
	offerBy,
	playDay,
	sign,
	teamOf,
} from "./market.fixtures";

// Until the app has the screens to answer the players (#1886), nothing of
// their requests nor of the end of their contracts reaches the user (#1618).

const TOP = "forge-top" as PlayerContract["player"];
const SQUAD = ["top", "sub", "jungle", "mid", "bot", "support"].map(
	(role) => `forge-${role}`,
);

/** What the block says of requests, sales and contracts, without repeats. */
const told = (facts: readonly Fact[]) => [
	...new Set(
		facts
			.map(({ type }) => type)
			.filter((type) => /^player\.|^contract\.|^market\./.test(type)),
	),
];
const nothingAsked = (game: MarketGame) =>
	expect(careerOf(game).market).toMatchObject({
		requests: [],
		listed: [],
		treatment: {},
	});

it("a season and the next preseason only extend the contracts that end", () => {
	const game = marketCareer();
	for (const id of SQUAD) sign(game, id, { untilSeason: 2026 });
	expect(told(playToTheEnd(game, "forge"))).toEqual([]);
	// Whoever wants out would ask for it as the preseason opens.
	change(game, { market: { ...careerOf(game).market, unsettled: [TOP] } });
	const facts = game.send("career.nextSeason", {});
	expect(told(facts)).toEqual(["contract.renewed"]);
	const extended = facts
		.filter(({ type, team }) => type === "contract.renewed" && team === "forge")
		.map(({ player }) => player);
	expect(extended.sort()).toEqual([...SQUAD].sort());
	for (const id of SQUAD) {
		expect(teamOf(game, id)).toBe("forge");
		expect(contractIn(game, id)?.untilSeason).toBe(2027);
	}
	expect(told(playDay(game))).toEqual([]);
	nothingAsked(game);
	expect(game.query("career.overview", {})).not.toHaveProperty("requests");
});

it("nobody asks to leave when he is denied a move he wanted", () => {
	const game = marketCareer();
	for (const role of ["mid", "bot", "support"])
		sign(game, `shoal-${role}`, { salary: 20_000 });
	const offer = { from: "shoal", player: TOP, fee: 1_000, years: 2 };
	const probe = game.session();
	const ask = answersIn(offerBy(game, { ...offer, salary: 20_000 })).at(-1);
	game.restore(probe);
	offerBy(game, { ...offer, salary: ask?.ask ?? 20_000 });
	const offerId = careerOf(game).market.negotiations[0]?.offerId;
	const facts = game.send("market.answer", { offerId, answer: "reject" });
	expect(careerOf(game).market.unsettled).toEqual([TOP]);
	expect(told(facts)).toEqual(["market.offerAnswered"]);
	nothingAsked(game);
	expect(
		game.attempt("market.answerRequest", { player: TOP, answer: "reject" }),
	).toMatchObject({ ok: false, error: { code: "wrong-action" } });
});

it("listing or releasing a player asks nothing of the user", () => {
	const game = marketCareer();
	const listed = game.send("market.setListed", { player: TOP, listed: true });
	expect(told(listed)).toEqual(["market.listed"]);
	const released = game.send("contract.release", { player: TOP });
	expect(told(released)).toEqual(["contract.released"]);
	nothingAsked(game);
});
