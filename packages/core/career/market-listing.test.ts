import type { PlayerContract } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { reread } from "./career.fixtures";
import {
	actAs,
	answersIn,
	careerOf,
	change,
	contractIn,
	type MarketGame,
	marketCareer,
	offerBy,
	sign,
	teamOf,
} from "./market.fixtures";
import { setListedFrom } from "./market-listing";
import { playerRow } from "./market-views.fixtures";
import { closeWindows } from "./staff-market.fixtures";

// Plan 17, market screen, K1, K3 and K6 (#1882): a club puts one of its
// players up for sale.

type Id = PlayerContract["player"];
const SUB = "forge-sub" as Id;
const RIVAL = "shoal-sub" as Id;
const refused = (code: string) => ({ ok: false, error: { code, params: {} } });
const listedIn = (game: MarketGame) => careerOf(game).market.listed;
const list = (game: MarketGame, player: string, listed = true) =>
	game.attempt("market.setListed", { player, listed });

describe("market.setListed (K1)", () => {
	it("puts a player up for sale and takes him off", () => {
		const game = marketCareer();
		expect(
			game.send("market.setListed", { player: SUB, listed: true }),
		).toMatchObject([{ type: "market.listed", player: SUB, listed: true }]);
		expect(playerRow(game, SUB)?.status).toBe("listed");
		expect(
			game.send("market.setListed", { player: SUB, listed: false }),
		).toMatchObject([{ type: "market.listed", player: SUB, listed: false }]);
		expect(playerRow(game, SUB)?.status).toBe("club");
	});

	it("also with every window closed", () => {
		const game = marketCareer();
		closeWindows(game);
		expect(list(game, SUB)).toMatchObject({ ok: true });
	});

	it("only one's own players", () => {
		const game = marketCareer({ free: true });
		for (const player of ["shoal-top", RIVAL, "nobody"])
			expect(list(game, player)).toEqual(refused("wrong-action"));
	});

	it("says when nothing changes", () => {
		const game = marketCareer();
		expect(list(game, SUB, false)).toEqual(refused("no-change"));
		list(game, SUB);
		expect(list(game, SUB)).toEqual(refused("no-change"));
		expect(listedIn(game)).toEqual([SUB]);
	});
});

describe("whoever is for sale (K3)", () => {
	/** Forge's substitute, sold to Shoal for what he asks. */
	function sell(game: MarketGame) {
		const low = {
			from: "shoal",
			player: SUB,
			fee: 1_000,
			salary: 20_000,
			years: 2,
		};
		const probe = game.session();
		const ask = answersIn(offerBy(game, low)).at(-1)?.ask ?? low.salary;
		game.restore(probe);
		offerBy(game, { ...low, salary: ask });
		const [offer] = careerOf(game).market.negotiations;
		game.send("market.answer", { offerId: offer?.offerId, answer: "sell" });
	}

	it("is not any more once he is sold", () => {
		const game = marketCareer();
		for (const role of ["mid", "bot", "support"])
			sign(game, `shoal-${role}`, { salary: 20_000 });
		list(game, SUB);
		sell(game);
		expect(teamOf(game, SUB)).toBe("shoal");
		expect(listedIn(game)).toEqual([]);
	});

	it("nor once he renews, whoever his club is", () => {
		for (const [team, player] of [
			["forge", SUB],
			["shoal", RIVAL],
		] as const) {
			const game = marketCareer();
			actAs(game, setListedFrom, { team, player, listed: true });
			expect(listedIn(game)).toEqual([player]);
			const low = { from: team, player, fee: 0, salary: 20_000, years: 3 };
			const ask = answersIn(offerBy(game, low)).at(-1)?.ask;
			if (ask) offerBy(game, { ...low, salary: ask });
			expect(contractIn(game, player)?.untilSeason).toBe(2028);
			expect(listedIn(game)).toEqual([]);
		}
	});

	it("stays so while the user plays, in an AI club as well (K5)", () => {
		const game = marketCareer({ answers: true });
		actAs(game, setListedFrom, { team: "shoal", player: RIVAL, listed: true });
		list(game, SUB);
		expect(listedIn(game)).toEqual([RIVAL, SUB]);
		expect(playerRow(game, RIVAL)?.status).toBe("listed");
	});
});

it("K6: is remembered after closing and opening the career", async () => {
	const start = marketCareer();
	const session = start.session();
	const players = [SUB, "forge-top", "forge-mid"];
	await fc.assert(
		fc.property(
			fc.array(fc.tuple(fc.constantFrom(...players), fc.boolean())),
			(steps) => {
				start.restore(session);
				const expected = new Set<string>();
				for (const [player, listed] of steps) {
					expect(list(start, player, listed).ok).toBe(
						expected.has(player) !== listed,
					);
					if (listed) expected.add(player);
					else expected.delete(player);
				}
				const back = reread(start.session().state).career;
				expect(new Set(back?.market.listed)).toEqual(expected);
				expect(back?.market).toEqual(careerOf(start).market);
			},
		),
		{ numRuns: 30 },
	);
});

it("a career from before the listing has nobody for sale", () => {
	const game = marketCareer();
	const { listed: _, ...market } = careerOf(game).market;
	change(game, { market: market as never });
	expect(reread(game.session().state).career?.market.listed).toEqual([]);
});
