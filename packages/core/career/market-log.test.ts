import {
	marketClosed as closedSchema,
	type MarketClosed,
	type MarketMoves,
	marketMoves as movesSchema,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { sackable } from "./career.fixtures";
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
	teamOf,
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
const RENEWAL = { player: "forge-sub", fee: 0, salary: 200_000, years: 3 };
/** An answer told by hand, where the core would need a whole negotiation. */
const ANSWERED = { type: "market.offerAnswered", answer: "counter" };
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
/** The user leaves for `team`, in the middle of the window. */
function join(game: Recorded, team: string) {
	const offerId = `offer-2026-0-${team}`;
	const offer = { offerId, team, expires: 20, kind: "preseason" as const };
	change(game, { offers: [offer] });
	game.send("career.acceptOffer", { offerId });
}
/** The AI manager of `from` pays the clause of Shoal's substitute. */
function paysClause(game: Recorded, from = "breakwater") {
	sign(game, SUB, { buyout: 1_000, salary: 20_000 });
	const terms = { from, fee: 1_000, salary: 400_000, decision: VACANCY };
	game.rival({ ...low, ...terms });
	expect(teamOf(game, SUB)).toBe(from);
}
const VACANCY = {
	points: { need: 30 },
	profile: { profile: "winNow", points: 2 },
};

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
				asked: { club: answer?.ask, person: null },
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

	it("keeps what each one asked for, whoever spoke last", () => {
		const game = start();
		const offer = { ...low, player: "forge-sub", from: "shoal", fee: 1_000 };
		game.rival(offer);
		const { offerId } = negotiationOf(game, "forge-sub", "shoal") ?? {};
		game.told.push(
			{ ...ANSWERED, offerId, position: 9_000, by: "club", ask: 3_574_986 },
			{ ...ANSWERED, offerId, position: 9_001, by: "player", ask: 1_651_644 },
			{ ...ANSWERED, offerId, position: 9_002, by: "club", answer: "expired" },
		);
		while (negotiationOf(game, "forge-sub", "shoal")) game.play();
		expect(closed(game)).toMatchObject([
			{
				outcome: "expired",
				club: "counter",
				person: "counter",
				asked: { club: 3_574_986, person: 1_651_644 },
			},
		]);
	});

	it("keeps the salary he asked for when the user does not sell", () => {
		const game = start();
		game.rival({ ...low, player: "forge-sub", from: "shoal", fee: 1_000 });
		const { offerId } = negotiationOf(game, "forge-sub", "shoal") ?? {};
		game.told.push({
			...ANSWERED,
			offerId,
			position: 9_000,
			by: "player",
			ask: 90_000,
		});
		game.told.push(
			...game
				.send("market.answer", { offerId, answer: "reject" })
				.map((fact) => ({ ...fact, position: 9_001 })),
		);
		expect(closed(game)).toMatchObject([
			{ club: "reject", asked: { club: null, person: 90_000 } },
		]);
	});

	it("tells nothing of the player once his club says no", () => {
		const game = start();
		const [first] = answersIn(game.send("market.offer", low) as never);
		const fee = first?.ask ?? 0;
		const [, his] = answersIn(
			game.send("market.offer", { ...low, fee }) as never,
		);
		expect(his).toMatchObject({ by: "player", answer: "counter" });
		game.send("market.offer", low);
		expect(closed(game)).toMatchObject([
			{ club: "reject", person: null, asked: { person: null } },
		]);
	});

	it("tells whom he chose only if he signed that day", () => {
		const signs = (days: number) => {
			const game = start({ free: true });
			insist(game, low);
			const { offerId } = negotiationOf(game, SUB) ?? {};
			game.send("market.withdraw", { offerId });
			game.told.push({
				type: "market.transferred",
				position: 9_000,
				day: today(game) + days,
				player: SUB,
				from: null,
				to: "breakwater",
				fee: 0,
			});
			return closed(game)[0]?.chose;
		};
		expect(signs(0)).toBe("breakwater");
		expect(signs(1)).toBeNull();
	});

	it("does not take an earlier signing for the answer to a new offer", () => {
		const game = start({ free: true });
		game.told.push({
			type: "market.transferred",
			position: 0,
			day: today(game),
			player: SUB,
			from: null,
			to: "forge",
			fee: 0,
		});
		insist(game, low);
		const { offerId } = negotiationOf(game, SUB) ?? {};
		game.send("market.withdraw", { offerId });
		expect(closed(game)).toMatchObject([{ outcome: "withdrawn" }]);
	});

	it("forgets those of an earlier window of the season", () => {
		const game = start();
		insist(game, low);
		expect(closed(game)).toHaveLength(1);
		const { season } = careerOf(game);
		if (!season.season) throw new Error("no season");
		const { formats } = sackable(season.season.formats);
		change(game, {
			season: {
				...season,
				season: { ...season.season, formats, calendar: [] },
			},
		});
		onDay(game, 36);
		expect(closed(game)).toEqual([]);
	});

	it.each([
		["renewed", (game: Recorded) => insist(game, { ...RENEWAL })],
		[
			"released",
			(game: Recorded) =>
				void game.send("contract.release", { player: "forge-sub" }),
		],
	])("tells that the user %s him with an offer to answer", (end, act) => {
		const game = start();
		game.rival({ ...low, player: "forge-sub", from: "shoal", fee: 1_000 });
		act(game);
		expect(closed(game).find(({ from }) => from === "shoal")).toMatchObject({
			outcome: "expired",
			club: null,
			ended: end,
		});
	});

	it("counts from the day the user joins the club", () => {
		const game = start({ personality: "mercenary" });
		insist(game, { ...RENEWAL });
		paysClause(game);
		join(game, "breakwater");
		expect(closed(game)).toEqual([]);
		insist(game, { ...RENEWAL, player: "breakwater-sub" });
		expect(closed(game)).toMatchObject([
			{ from: "breakwater", player: "breakwater-sub", outcome: "signed" },
		]);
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

	it("tells whose each offer was when the user changes club", () => {
		const game = start({ personality: "mercenary" });
		insist(game, { ...low, player: "sunspoke-sub", salary: 400_000 });
		paysClause(game);
		join(game, "breakwater");
		const kinds = () => only(game).map(({ to, reason }) => [to, reason.kind]);
		expect(kinds()).toEqual([
			["breakwater", "clause"],
			["forge", "yours"],
		]);
	});

	it("does not give the user what their old club signs without them", () => {
		const game = start({ personality: "mercenary" });
		change(game, { sacked: { season: 2026, reason: "trust" as never } });
		paysClause(game, "forge");
		expect(only(game)).toMatchObject([
			{ to: "forge", reason: { kind: "clause" } },
		]);
	});

	it("an automatic wage raise keeps the reason for choosing the player", () => {
		const game = start({ team: "shoal" });
		const decision = {
			points: { need: 30 },
			profile: { profile: "saver", points: -4 },
		};
		game.rival({ ...low, from: "forge", decision });
		const { offerId } = negotiationOf(game, SUB, "forge") ?? {};
		const facts = game.send("market.answer", { offerId, answer: "sell" });
		const raise = facts.find(({ type }) => type === "market.offerMade");
		expect(raise?.decision).toBeDefined();
		expect(raise?.decision).not.toHaveProperty("profile");
		expect(only(game)[0]?.reason.profile).toBe("saver");
	});

	it("keeps the decisive profile alongside a paid clause", () => {
		const game = start({ personality: "mercenary" });
		paysClause(game);
		expect(only(game)[0]?.reason).toEqual({
			kind: "clause",
			profile: "winNow",
		});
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

	it.each([
		["saver", -4, "saver"],
		// Nobody backs the young by signing a veteran.
		["youth", -4, null],
		["youth", 4, "youth"],
		["steady", 1, null],
		// Its weights cancelled out in him, and still ruled out someone else.
		["winNow", 0, "winNow"],
		// He has no room to grow: no bet on the young.
		["youth", 0, null],
	] as const)("%s with %i points", (profile, points, expected) => {
		const game = start({ free: true });
		const decision = { points: { need: 30 }, profile: { profile, points } };
		game.rival({ ...low, from: "breakwater", salary: 400_000, decision });
		while (!only(game).length) game.play();
		expect(only(game)[0]?.reason.profile).toBe(expected);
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

	it.each([
		// A neutral manager would have renewed him.
		["contract.expired", 5, "saver", -9, "letGo", "saver"],
		// Nor would a neutral one: the profile only agrees.
		["contract.expired", -1, "saver", -9, "letGo", null],
		["contract.expired", 0, "saver", -9, "letGo", null],
		["contract.expired", -9, "youth", 4, "letGo", null],
		["contract.released", -9, "winNow", 3, "room", "winNow"],
		// A release keeps the profile only if it decided, whatever its sign.
		["contract.released", -9, "saver", -2, "room", "saver"],
	])(
		"tells why an AI club did without him: %s at %i, %s %i",
		(type, level, profile, points, kind, tips) => {
			const game = start();
			const decision = {
				points: { need: 10, level: level - 10 },
				profile: { profile, points },
			};
			const fact = {
				type,
				position: 9_000,
				player: "shoal-top",
				team: "shoal",
			};
			game.told.push({ ...fact, day: 2, decision });
			expect(only(game)[0]?.reason).toEqual({ kind, profile: tips });
		},
	);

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
