import type { PlayerRequest } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Fact, reread, sackable } from "./career.fixtures";
import {
	answersIn,
	careerOf,
	change,
	type MarketGame,
	marketCareer,
	onDay,
	sign,
	teamOf,
} from "./market.fixtures";

// A request to leave is met by putting the player up for sale (plan 17, R3).
// Taking him off in the same window breaks that promise (#1882).

type Id = PlayerRequest["player"];
const TOP = "forge-top" as Id;
const marketNow = (game: MarketGame) => careerOf(game).market;

/** Forge's top asked to leave; the second window opens on day 35. */
function wantsOut() {
	const game = marketCareer({ answers: true });
	const { season } = careerOf(game);
	if (!season.season) throw new Error("no season");
	const { formats } = sackable(season.season.formats);
	const request: PlayerRequest = {
		player: TOP,
		kind: "leave",
		window: 0,
		until: 999,
		status: "open",
	};
	change(game, {
		season: { ...season, season: { ...season.season, formats } },
		market: { ...marketNow(game), unsettled: [TOP], requests: [request] },
	});
	return game;
}

const list = (game: MarketGame, listed: boolean) =>
	game.send("market.setListed", { player: TOP, listed });
const accept = (game: MarketGame) =>
	game.send("market.answerRequest", { player: TOP, answer: "accept" });
const told = (facts: readonly Fact[]) =>
	facts
		.filter(({ type, player }) => /^player\./.test(type) && player === TOP)
		.map(({ type, answer }) => answer ?? type);
const treated = (game: MarketGame) => marketNow(game).treatment[TOP] ?? 0;
const requestIn = (game: MarketGame) =>
	marketNow(game).requests.find(({ player }) => player === TOP);
function reopen(game: MarketGame) {
	const session = game.session();
	const { setup } = session.state;
	game.restore({ ...session, state: { ...reread(session.state), setup } });
}

const ways = [
	["listing him", (game: MarketGame) => list(game, true)],
	["answering his request", accept],
] as const;

describe.each(ways)("taking him off the list after %s", (_, promise) => {
	it("is a refusal: it undoes the gain and he holds it against the club", () => {
		const refused = wantsOut();
		refused.send("market.answerRequest", { player: TOP, answer: "reject" });
		const game = wantsOut();
		expect(told(promise(game))).toEqual(["accept"]);
		expect(treated(game)).toBe(1);
		expect(told(list(game, false))).toEqual(["reject"]);
		expect(marketNow(game)).toEqual(marketNow(refused));
		expect(treated(game)).toBe(-1);
	});

	it("unsettles whoever was not any more", () => {
		const game = wantsOut();
		change(game, { market: { ...marketNow(game), unsettled: [] } });
		promise(game);
		list(game, false);
		expect(marketNow(game).unsettled).toEqual([TOP]);
	});

	it("is the same after opening the career in between", () => {
		const game = wantsOut();
		promise(game);
		reopen(game);
		expect(told(list(game, false))).toEqual(["reject"]);
		expect(treated(game)).toBe(-1);
		reopen(game);
		list(game, true);
		expect(told(list(game, false))).toEqual([]);
		expect(treated(game)).toBe(-1);
	});

	it("in a later window breaks nothing, and he can ask again", () => {
		const game = wantsOut();
		promise(game);
		onDay(game, 35);
		expect(told(list(game, false))).toEqual(["player.requested"]);
		expect(treated(game)).toBe(1);
	});

	it("counts from the window he was listed in, not the one he asked in", () => {
		const game = wantsOut();
		onDay(game, 35);
		promise(game);
		expect(told(list(game, false))).toEqual(["reject"]);
		expect(treated(game)).toBe(-1);
	});
});

it("listing and unlisting again and again gains and costs nothing more", async () => {
	const start = wantsOut();
	const session = start.session();
	await fc.assert(
		fc.property(
			fc.array(fc.constantFrom("list", "unlist", "accept", "reopen"), {
				maxLength: 10,
			}),
			(steps) => {
				start.restore(session);
				const status = () => requestIn(start)?.status;
				let broken = false;
				for (const step of steps) {
					const wasMet = status() === "met";
					if (step === "reopen") reopen(start);
					else if (step === "accept")
						start.attempt("market.answerRequest", {
							player: TOP,
							answer: "accept",
						});
					else
						start.attempt("market.setListed", {
							player: TOP,
							listed: step === "list",
						});
					broken ||= step === "unlist" && wasMet;
					expect(treated(start)).toBe(broken ? -1 : status() === "met" ? 1 : 0);
					expect(marketNow(start).requests).toHaveLength(1);
				}
			},
		),
		{ numRuns: 40 },
	);
});

describe("whoever leaves the list for another reason keeps the promise", () => {
	it("when he renews, also if he is listed anew and taken off", () => {
		const game = wantsOut();
		for (const role of ["mid", "bot", "support"])
			sign(game, `forge-${role}`, { salary: 20_000 });
		list(game, true);
		const low = { player: TOP, fee: 0, salary: 20_000, years: 3 };
		const first = game.send("market.offer", low);
		const salary = answersIn(first).at(-1)?.ask;
		const facts = salary
			? game.send("market.offer", { ...low, salary })
			: first;
		expect(facts.map(({ type }) => type)).toContain("contract.renewed");
		expect(marketNow(game).listed).toEqual([]);
		expect(told(facts)).toEqual([]);
		list(game, true);
		expect(told(list(game, false))).toEqual([]);
		expect(treated(game)).toBe(1);
	});

	it("when he is released", () => {
		const game = wantsOut();
		list(game, true);
		const facts = game.send("contract.release", { player: TOP });
		expect(told(facts)).toEqual([]);
		expect(teamOf(game, TOP)).toBeNull();
		expect(marketNow(game)).toMatchObject({ requests: [], unsettled: [] });
	});

	it("when he is sold", () => {
		const game = wantsOut();
		list(game, true);
		game.move({
			type: "market.transferred",
			player: TOP,
			from: "forge",
			to: "shoal",
			fee: 0,
		});
		const facts = game.send("market.setListed", {
			player: "forge-mid",
			listed: true,
		});
		expect(told(facts)).toEqual([]);
		expect(requestIn(game)).toBeUndefined();
		expect(marketNow(game).unsettled).toEqual([]);
	});
});
