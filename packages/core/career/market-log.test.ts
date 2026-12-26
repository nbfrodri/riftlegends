import {
	marketClosed as closedSchema,
	type MarketClosed,
	type MarketMoves,
	marketMoves as movesSchema,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import {
	answersIn,
	careerOf,
	change,
	type MarketGame,
	marketCareer,
	marketOf,
	negotiationOf,
	offerBy,
	onDay,
	playDay,
	sign,
} from "./market.fixtures";
import { marketClosed } from "./market-closed";
import { MARKET_LOG_FACTS } from "./market-log";
import { marketMoves } from "./market-moves";
import { offerStaffFrom } from "./staff-market";
import {
	agree,
	asClub,
	closeWindows,
	staffMarket,
} from "./staff-market.fixtures";

// Plan 17, G1 and V1 (#1887, #1888): what this window has left behind, from
// the facts: the negotiations of the user's that are over and every move.

const SUB = "shoal-sub";
const low = { player: SUB, fee: 0, salary: 20_000, years: 2 };
type Offer = Parameters<typeof offerBy>[1];

/** A game that keeps its facts, as the career's file does. */
function recorded<G extends MarketGame>(game: G, told: object[] = []) {
	const keep = <T extends object>(facts: readonly T[]) => {
		told.push(...facts);
		return [...facts];
	};
	return {
		...game,
		told,
		send: (kind: string, payload: object) =>
			keep(game.send(kind as never, payload as never)),
		rival: (offer: object) => keep(offerBy(game, offer as Offer)),
		play: () => keep(playDay(game)),
	};
}
type Recorded = ReturnType<typeof recorded>;
const start = (options: Parameters<typeof marketCareer>[0] = {}) =>
	recorded(marketCareer(options));

/** The facts the store hands over: only those of the log, in order. */
const facts = ({ told }: Pick<Recorded, "told">) =>
	(told as { type: string; position: number }[]).filter(({ type }) =>
		MARKET_LOG_FACTS.some((own) => own === type),
	);
const closed = (game: Recorded): MarketClosed =>
	closedSchema.parse(marketClosed(game.session().state, facts(game)));
const moves = (game: Recorded): MarketMoves =>
	movesSchema.parse(marketMoves(game.session().state, facts(game)));

/** Offers what they ask for, until nobody asks for more. */
function insist(game: Recorded, offer: typeof low) {
	const { ask, by } =
		answersIn(game.send("market.offer", offer) as never).at(-1) ?? {};
	if (ask === undefined) return;
	insist(game, { ...offer, [by === "club" ? "fee" : "salary"]: ask });
}
const today = (game: MarketGame) => marketOf(game).day;

describe("the negotiations that are over (G1)", () => {
	it("has none while they wait for somebody", () => {
		const game = start();
		game.send("market.offer", low);
		expect(closed(game)).toEqual([]);
	});

	it("tells the three yeses of a signing and its day", () => {
		const game = start();
		insist(game, low);
		expect(closed(game)).toEqual([
			expect.objectContaining({
				offerId: `market-2026-0-forge-${SUB}`,
				player: SUB,
				from: "forge",
				to: "shoal",
				outcome: "signed",
				club: "accept",
				person: "accept",
				chose: null,
				day: today(game),
			}),
		]);
	});

	it("tells a renewal and who refuses one", () => {
		const game = start();
		sign(game, "forge-mid", { salary: 20_000, untilSeason: 2027 });
		const offer = { player: "forge-mid", fee: 0, salary: 20_000, years: 2 };
		for (let round = 0; round < 3; round++) game.send("market.offer", offer);
		expect(closed(game)).toMatchObject([
			{ outcome: "refused", club: null, person: "reject", day: today(game) },
		]);
		const other = start();
		insist(other, { ...offer, salary: 200_000, years: 3 });
		expect(closed(other)).toMatchObject([
			{ kind: "renew", outcome: "signed", club: null, person: "accept" },
		]);
	});

	it("tells that the user did not sell, and nobody asked the player", () => {
		const game = start();
		game.rival({ ...low, player: "forge-sub", from: "shoal", fee: 1_000 });
		const { offerId } = negotiationOf(game, "forge-sub", "shoal") ?? {};
		game.send("market.answer", { offerId, answer: "reject" });
		expect(closed(game)).toMatchObject([
			{ from: "shoal", to: "forge", outcome: "refused", club: "reject" },
		]);
	});

	it("keeps an offer that nobody answered, which leaves the state", () => {
		const game = start();
		game.rival({ ...low, player: "forge-sub", from: "shoal", fee: 1_000 });
		while (negotiationOf(game, "forge-sub", "shoal")) game.play();
		expect(closed(game)).toMatchObject([
			{ player: "forge-sub", outcome: "expired", fee: 1_000 },
		]);
		expect(closed(game)[0]?.day).not.toBeNull();
		expect(closed(game)[0]?.day).toBeLessThanOrEqual(today(game));
	});

	it("tells what they asked for if the user let the window close", () => {
		const game = start();
		const [answer] = answersIn(game.send("market.offer", low) as never);
		closeWindows(game);
		expect(closed(game)).toMatchObject([
			{
				outcome: "expired",
				club: "counter",
				person: null,
				ask: answer?.ask,
				day: today(game) - 1,
			},
		]);
	});

	it("tells which club a free agent chose, on the day of the market", () => {
		const game = start({ free: true });
		insist(game, low);
		game.rival({ ...low, from: "breakwater", salary: 400_000 });
		while (negotiationOf(game, SUB)?.status === "interested") game.play();
		expect(closed(game)).toMatchObject([
			{ outcome: "refused", person: "reject", chose: "breakwater" },
		]);
		expect(closed(game)[0]?.day).toBeLessThan(today(game));
	});

	it("tells an offer taken back", () => {
		const game = start({ free: true });
		insist(game, low);
		const { offerId } = negotiationOf(game, SUB) ?? {};
		game.send("market.withdraw", { offerId });
		expect(closed(game)).toMatchObject([{ outcome: "withdrawn" }]);
	});

	it("tells the staff's, with their post", () => {
		const base = staffMarket();
		const game = { ...recorded(base), told: base.told as object[] };
		closeWindows(game);
		agree(game as never, { staff: "lou", post: { role: "headCoach" } });
		expect(closed(game)).toMatchObject([
			{ staff: "lou", post: { role: "headCoach" }, outcome: "signed" },
		]);
		asClub(base, offerStaffFrom, {
			from: "shoal",
			staff: "kit",
			post: { role: "psychologist" },
			salary: 1,
			years: 2,
		});
		expect(closed(game)).toHaveLength(1);
	});

	it("is empty again in the next season, and null without a club", () => {
		const game = start();
		insist(game, low);
		game.told.push({
			type: "season.created",
			position: 9_999,
			year: 2027,
		});
		expect(closed(game)).toEqual([]);
		change(game, { sacked: { season: 2026, reason: "trust" as never } });
		expect(marketClosed(game.session().state, facts(game))).toBeNull();
	});
});

describe("the moves of the window (V1)", () => {
	const only = (game: Recorded) => moves(game).moves;

	it("tells since when each league has moved", () => {
		const { leagues, year } = moves(start());
		expect(year).toBe(2026);
		expect(leagues).toHaveLength(1);
		expect(leagues[0]?.since).toBeLessThan(0);
		expect(only(start())).toEqual([]);
	});

	it("tells the user's signing with its price", () => {
		const game = start();
		insist(game, low);
		const [{ fee = 0 } = {}] = closed(game);
		expect(only(game)).toEqual([
			{
				player: SUB,
				from: "shoal",
				to: "forge",
				fee,
				day: today(game),
				reason: { kind: "yours", profile: null },
			},
		]);
	});

	it("tells a paid clause", () => {
		const game = start({ personality: "mercenary" });
		sign(game, SUB, { buyout: 1_000, salary: 20_000 });
		const clause = { ...low, from: "breakwater", fee: 1_000 };
		game.rival({ ...clause, salary: 400_000 });
		expect(only(game)).toMatchObject([
			{ to: "breakwater", fee: 1_000, reason: { kind: "clause" } },
		]);
	});

	it.each([
		[{ need: 30, level: 40 }, "vacancy"],
		[{ need: 5, level: -2 }, "upgrade"],
		[{ level: 6, potential: 4 }, "upgrade"],
		[{ level: 2, potential: 8 }, "potential"],
		[{ experience: 3, level: 1 }, "experience"],
		[{ forSale: 3, level: 1, cost: -40 }, "forSale"],
		[{ lastResort: 300 }, "vacancy"],
	])("reads %o as %s", (points, kind) => {
		const game = start({ free: true });
		const decision = { points, profile: { profile: "winNow", points: 2 } };
		game.rival({ ...low, from: "breakwater", salary: 400_000, decision });
		while (!only(game).length) game.play();
		expect(only(game)).toMatchObject([
			{ from: null, to: "breakwater", reason: { kind, profile: "winNow" } },
		]);
	});

	it("tells no profile that weighed against it, nor a steady one", () => {
		for (const profile of [
			{ profile: "saver", points: -4 },
			{ profile: "steady", points: 1 },
		]) {
			const game = start({ free: true });
			const decision = { points: { need: 30 }, profile };
			game.rival({ ...low, from: "breakwater", salary: 400_000, decision });
			while (!only(game).length) game.play();
			expect(only(game)[0]?.reason.profile).toBeNull();
		}
	});

	it("tells who is released and whose contract ended, newest first", () => {
		const game = start();
		game.told.push(
			{
				type: "contract.expired",
				position: 9_000,
				day: -1,
				player: "shoal-mid",
				team: "shoal",
			},
			{
				type: "contract.released",
				position: 9_001,
				day: 2,
				player: "shoal-top",
				team: "shoal",
			},
		);
		expect(only(game)).toMatchObject([
			{ player: "shoal-top", to: null, fee: 0, reason: { kind: "released" } },
			{ player: "shoal-mid", to: null, reason: { kind: "expired" } },
		]);
	});

	it("leaves out the staff and what an earlier window saw", () => {
		const base = staffMarket();
		const game = { ...recorded(base), told: base.told as object[] };
		agree(game as never, { staff: "lou", post: { role: "headCoach" } });
		expect(only(game)).toEqual([]);
		const moved = start();
		insist(moved, low);
		const { since } = moves(moved).leagues[0] ?? { since: 0 };
		const early = moved.told.map((fact) =>
			(fact as { type: string }).type === "market.transferred"
				? { ...fact, day: since - 1 }
				: fact,
		);
		expect(marketMoves(moved.session().state, early as never)?.moves).toEqual(
			[],
		);
	});

	it("goes on without a club, and is null before a career", () => {
		const game = start();
		insist(game, low);
		change(game, { sacked: { season: 2026, reason: "trust" as never } });
		expect(only(game)).toHaveLength(1);
		const empty = { ...game.session().state, career: undefined };
		expect(marketMoves(empty as never, [])).toBeNull();
	});
});

it("an offer and its answers say their day, also between two days with series", () => {
	const game = start({ free: true });
	insist(game, low);
	onDay(game, today(game));
	while (negotiationOf(game, SUB)?.status === "interested") game.play();
	const days = facts(game).map((fact) => (fact as { day?: number }).day);
	expect(days.every((day) => typeof day === "number")).toBe(true);
	expect(careerOf(game).market.negotiations).toHaveLength(1);
});
