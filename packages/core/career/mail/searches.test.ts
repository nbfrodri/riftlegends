import type { KeptMessage } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import {
	careerOf,
	change,
	enrich,
	playDay,
	sign,
} from "../market.fixtures";
import { setLevels } from "../market-players.fixtures";
import { lastDay, need, rest, target } from "../search/search.fixtures";
import { offerStaffFrom } from "../staff-market";
import {
	asClub,
	type StaffGame,
	signStaff,
	staffMarket,
} from "../staff-market.fixtures";
import { kept, nextSeason, tell } from "./kept.fixtures";

// Plans 56 and 58 (#2118): who comes back from a search writes to the manager.

const searchesIn = (game: StaffGame) =>
	kept(game).messages.filter(
		(message): message is Extract<KeptMessage, { kind: "search" }> =>
			message.kind === "search",
	);

/** Cy comes back on day -10 with whoever is of `level` or better. */
function delivered(level: number) {
	const game = staffMarket();
	enrich(game, "forge");
	game.move({
		type: "contract.released",
		player: "sunspoke-mid",
		team: "sunspoke",
	});
	setLevels(game, { "forge-top": 50, [target]: level });
	sign(game, target, { buyout: 50_000 });
	rest(game, -20);
	game.send("search.start", {
		person: "cy",
		need: { ...need, minLevel: level > 90 ? 90 : 100 },
	});
	expect(searchesIn(game)).toEqual([]);
	rest(game, -11);
	game.send("season.playDay", { day: -10 });
	return game;
}

describe("a search that ends", () => {
	it("tells whom they have found, the day they are back", () => {
		const game = delivered(100);
		const [message] = searchesIn(game);
		expect(message).toMatchObject({
			staff: "cy",
			role: "top",
			outcome: "found",
			players: [target],
			until: -10,
			year: 2026,
			day: -10,
			team: "forge",
		});
		expect(message?.news).toBe(message?.position);
		expect(searchesIn(game)).toHaveLength(1);
	});

	it("tells that there is nobody", () => {
		expect(searchesIn(delivered(80))).toMatchObject([
			{ staff: "cy", outcome: "nobody", players: [] },
		]);
	});

	it("tells that another club took them halfway, and why its post is empty", () => {
		const game = staffMarket();
		enrich(game, "shoal");
		signStaff(game, "cy", { buyout: 50_000 });
		game.send("search.start", { person: "cy", need });
		asClub(game, offerStaffFrom, {
			staff: "cy",
			from: "shoal",
			post: { role: "assistantCoach" },
			salary: 1_000_000,
			years: 3,
		});
		expect(searchesIn(game)).toMatchObject([
			{ staff: "cy", outcome: "left", players: [] },
		]);
		expect(kept(game).messages.map(({ kind }) => kind)).toContain("poached");
	});

	it("tells that the season ended first", () => {
		const game = staffMarket();
		game.send("search.start", { person: "cy", need });
		tell(game, nextSeason(game, 2027), {
			type: "search.finished",
			person: "cy",
			found: { closed: "seasonEnded" },
		});
		expect(searchesIn(game)).toMatchObject([{ outcome: "seasonEnded" }]);
	});

	it.each([
		["cancels it", "search.cancel", { person: "cy" }],
		["sacks them", "staff.release", { staff: "cy" }],
		[
			"gives them another post",
			"staff.assign",
			{ team: "forge", post: { role: "assistantCoach" }, person: "cy" },
		],
	])("says nothing if the user %s (N1)", (_, kind, payload) => {
		const game = staffMarket();
		enrich(game, "forge");
		game.send("search.start", { person: "cy", need });
		game.send(kind, payload);
		expect(careerOf(game).searches?.running).toEqual([]);
		expect(searchesIn(game)).toEqual([]);
	});

	it("says nothing on taking another club, which starts without lists", () => {
		const game = delivered(100);
		const offerId = "offer-2026-0-shoal";
		change(game, {
			offers: [{ team: "shoal", kind: "preseason", offerId, expires: 40 }],
		});
		game.send("search.start", { person: "cy", need });
		game.send("career.acceptOffer", { offerId });
		expect(searchesIn(game).map(({ outcome }) => outcome)).toEqual(["found"]);
		expect(game.query("market.searches", {})).toMatchObject({
			running: [],
			lists: [],
		});
	});

	it("is dated on its day also when a series is played on it", () => {
		const game = staffMarket();
		game.send("search.start", { person: "cy", need });
		while (!searchesIn(game).length) playDay(game);
		expect(searchesIn(game)[0]).toMatchObject({ until: 9, day: 9 });
		expect(lastDay(game)).toBeGreaterThan(9);
	});
});
