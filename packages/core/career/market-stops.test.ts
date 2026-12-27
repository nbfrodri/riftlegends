import type { SeasonStop } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { playToTheEnd, sackable } from "./career.fixtures";
import { pressContinue } from "./continue.fixtures";
import {
	careerOf,
	change,
	enrich,
	type MarketGame,
	marketCareer,
	marketOf,
	negotiationOf,
	offerBy,
	sign,
} from "./market.fixtures";
import { squadsOf, vacanciesOf } from "./market-squads";
import { nextOffseason } from "./offseason.fixtures";

// What of the market stops «Continuar» (plan 17, P8 and P9; #1741): a window
// that opens, what the user has to answer and the last day.

const stopsOf = (game: MarketGame) =>
	(game.query("season.overview", {}).stops ?? []) as SeasonStop[];
const kinds = (stops: readonly SeasonStop[]) => stops.map(({ kind }) => kind);
const today = (game: MarketGame) => marketOf(game).day;

/** Rests on the market's days up to `day`. */
function restUntil(game: MarketGame, day: number) {
	while (today(game) < day)
		game.send("season.playDay", {
			day: game.query("season.overview", {}).day as number,
		});
	expect(today(game)).toBe(day);
}

/** Nobody asks for anything, so only what each test does stops it. */
const quiet = (game: MarketGame) => {
	const { market } = careerOf(game);
	change(game, { market: { ...market, requests: [] } });
	return game;
};

describe("a window of the user's league that opens (P8)", () => {
	/** Forge's league in two splits: a window opens between them. */
	function twoSplits() {
		const game = marketCareer();
		const { season } = careerOf(game);
		if (!season.season) throw new Error("no season");
		const { formats } = sackable(season.season.formats);
		change(game, {
			season: { ...season, season: { ...season.season, formats } },
		});
		playToTheEnd(
			game,
			"forge",
			() => 100,
			() => game.query("season.overview", {}).day === 35,
		);
		return quiet(game);
	}

	it("stops on its first day, once", () => {
		const game = twoSplits();
		expect(kinds(stopsOf(game))).not.toContain("opens");
		const { stops } = pressContinue(game);
		expect(today(game)).toBe(35);
		expect(kinds(stops)).toContain("opens");
		const next = pressContinue(game);
		expect(kinds(next.stops)).not.toContain("opens");
		expect(today(game)).toBeGreaterThan(35);
	});
});

describe("what waits for the user's answer (P8)", () => {
	it("stops for an offer received, which can still be answered", () => {
		const game = quiet(nextOffseason());
		enrich(game, "shoal");
		expect(kinds(stopsOf(game))).toEqual(["opens"]);
		offerBy(game, {
			from: "shoal",
			player: "forge-top" as never,
			fee: 1_000,
			salary: 900_000,
			years: 2,
		});
		const offer = negotiationOf(game, "forge-top", "shoal");
		if (offer?.status !== "received") throw new Error("nothing to answer");
		const id = `${offer.offerId}/1`;
		expect(stopsOf(game)).toContainEqual({ kind: "offer", id });
		expect(stopsOf(game)).not.toContainEqual({ kind: "due", id });
		// It lapses as the window closes, on the round of that day.
		restUntil(game, 4);
		expect(stopsOf(game)).toEqual(
			expect.arrayContaining([
				{ kind: "due", id },
				{ kind: "lastDay", id: "4" },
			]),
		);
		expect(
			game.attempt("market.answer", {
				offerId: offer.offerId,
				answer: "reject",
			}).ok,
		).toBe(true);
	});

	it("stops for the answer of a free agent", () => {
		const game = quiet(nextOffseason({ free: true }));
		enrich(game, "forge");
		game.send("market.offer", {
			player: "shoal-sub",
			fee: 0,
			salary: 900_000,
			years: 2,
		});
		expect(negotiationOf(game, "shoal-sub")?.status).toBe("interested");
		const { stops } = pressContinue(game);
		expect(negotiationOf(game, "shoal-sub")?.status).toBe("over");
		expect(kinds(stops)).toContain("answer");
	});

	it("stops on the last day a request can be answered", () => {
		const game = nextOffseason({ asks: true });
		const open = () =>
			careerOf(game).market.requests.filter(({ status }) => status === "open");
		const [request] = open();
		if (!request) throw new Error("nobody asks");
		expect(kinds(stopsOf(game))).not.toContain("due");
		let stops: readonly SeasonStop[] = [];
		while (!kinds(stops).includes("due")) {
			({ stops } = pressContinue(game));
			expect(open()).toContainEqual(request);
		}
		expect(today(game)).toBeLessThanOrEqual(request.until);
		expect(game.query("season.overview", {}).day).toBeGreaterThan(
			request.until,
		);
		expect(
			game.attempt("market.answerRequest", {
				player: request.player,
				answer: "reject",
			}).ok,
		).toBe(true);
	});
});

describe("the last day (P9)", () => {
	it("stops with a negotiation still open", () => {
		const game = quiet(nextOffseason({ free: true }));
		enrich(game, "forge");
		restUntil(game, 4);
		expect(kinds(stopsOf(game))).not.toContain("lastDay");
		game.send("market.offer", {
			player: "shoal-sub",
			fee: 0,
			salary: 900_000,
			years: 2,
		});
		expect(stopsOf(game)).toContainEqual({ kind: "lastDay", id: "4" });
	});

	/** Forge without its mid laner, which no command of the user allows. */
	const short = () => {
		const game = quiet(nextOffseason());
		game.move({
			type: "contract.released",
			player: "forge-mid",
			team: "forge",
		});
		return game;
	};

	it("tells the positions with nobody, and does not go past it", () => {
		const game = short();
		restUntil(game, 4);
		expect(stopsOf(game)).toContainEqual({
			kind: "lastDay",
			id: "4",
			missing: ["mid"],
		});
		expect(game.attempt("season.playDay", { day: 7 })).toMatchObject({
			ok: false,
			error: { code: "roster-minimum", params: { role: "mid" } },
		});
		expect(today(game)).toBe(4);
	});

	it("goes past it once a free agent takes the place that day", () => {
		const game = short();
		enrich(game, "forge");
		restUntil(game, 4);
		game.send("market.offer", {
			player: "forge-mid",
			fee: 0,
			salary: 900_000,
			years: 2,
		});
		expect(negotiationOf(game, "forge-mid")?.status).toBe("interested");
		expect(game.attempt("season.playDay", { day: 7 }).ok).toBe(true);
		const own = squadsOf(marketOf(game)).clubs.get("forge");
		expect(own && vacanciesOf(own)).toEqual([]);
	});

	it("lets the rest of the league close short clubs of others", () => {
		const game = quiet(nextOffseason());
		sign(game, "forge-mid", { untilSeason: 2030 });
		game.move({
			type: "contract.released",
			player: "shoal-mid",
			team: "shoal",
		});
		restUntil(game, 4);
		expect(kinds(stopsOf(game))).not.toContain("lastDay");
		expect(game.attempt("season.playDay", { day: 7 }).ok).toBe(true);
	});
});
