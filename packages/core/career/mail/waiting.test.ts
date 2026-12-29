import type {
	CareerOffers,
	CareerOverview,
	WaitingMail,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { beforeEach, describe, expect, it } from "vitest";
import type { Career } from "../career";
import { careerCore } from "../career.fixtures";
import {
	answersIn,
	careerOf,
	change,
	contractIn,
	enrich,
	type MarketGame,
	marketCareer,
	negotiationOf,
	offerBy,
	onDay,
} from "../market.fixtures";
import { negotiationsOf } from "../market-views.fixtures";
import { closeWindows, staffMarket } from "../staff-market.fixtures";
import {
	benchOffer,
	madeOffer,
	madeRequest,
	mailOf,
	type OfferTerms,
} from "./mail.fixtures";

// Plan 56, E1, E2, E4, E5 and N1 to N3 (#2121): what waits for the manager.

type Market = Career["market"];
const MINE = ["forge-top", "forge-sub", "forge-mid"];
const RIVALS = ["shoal", "breakwater", "sunspoke"];
const REQUESTS = ["renew", "minutes", "leave"];

/** Puts offers, requests and benches in the career, whatever was there. */
function seed(
	game: MarketGame,
	{
		offers = [],
		requests = [],
		benches = [],
	}: {
		offers?: readonly OfferTerms[];
		requests?: readonly Parameters<typeof madeRequest>[0][];
		benches?: readonly ReturnType<typeof benchOffer>[];
	},
) {
	const market = {
		...careerOf(game).market,
		negotiations: offers.map((terms) => madeOffer(game, terms)),
		requests: requests.map(madeRequest),
	} as unknown as Market;
	change(game, { market, offers: benches as Career["offers"] });
}

/** The league starts a month later, so the window has market days left. */
function startLater(game: MarketGame) {
	const { season: session } = careerOf(game);
	const { season } = session;
	if (!season) throw new Error("no season");
	const formats = season.formats.map((format) => ({
		...format,
		stages: format.stages.map((stage) => ({
			...stage,
			window: { ...stage.window, startWeek: stage.window.startWeek + 4 },
		})),
	}));
	change(game, { season: { ...session, season: { ...season, formats } } });
}

/** Each thing to answer in the mail, whatever message it goes in. */
const mattersIn = (mail: WaitingMail) =>
	mail
		.flatMap((message) => {
			if (message.kind === "offers") return message.offers;
			if (message.kind === "requests")
				return message.players.map((player) => `${message.asks} ${player}`);
			return [message.kind === "dilemma" ? message.id : message.offerId];
		})
		.sort();
const daysOf = (mail: WaitingMail) => mail.map(({ day }) => day);

let game: MarketGame;
beforeEach(() => {
	game = marketCareer({ free: true });
});

describe("what waits (E1)", () => {
	const opened = marketCareer({ free: true }).session();
	const subset = <T>(items: readonly T[]) => fc.subarray([...items]);
	const received = fc
		.uniqueArray(
			fc.record({
				from: fc.constantFrom(...RIVALS),
				player: fc.constantFrom(...MINE),
				to: fc.constant("forge"),
				fee: fc.integer({ min: 0, max: 900_000 }),
				kind: fc.constantFrom("transfer", "buyout"),
				status: fc.constantFrom("received", "received", "over"),
			}),
			{ selector: ({ from, player }) => `${from} ${player}` },
		)
		.map((offers): OfferTerms[] => offers);
	const asks = fc.constantFrom(
		{ by: "club", amount: 400_000 },
		{ by: "player", amount: 300_000 },
	);
	const own = subset([
		{ from: "forge", to: "shoal", player: "shoal-top" },
		{ from: "forge", to: "breakwater", player: "breakwater-sub" },
		{ from: "forge", to: "forge", player: "forge-bot", kind: "renew" },
	]).chain((targets) =>
		fc.tuple(
			...targets.map((target) =>
				fc.oneof(
					fc.constant({ ...target, status: "over" }),
					fc.constant({ ...target, status: "open" }),
					asks.map((asked) => ({ ...target, status: "open", asks: asked })),
				),
			),
		),
	);
	const free = subset([
		{
			from: "forge",
			to: null,
			player: "shoal-sub",
			kind: "sign",
			status: "interested",
		},
	]);
	const requests = subset(MINE).chain((players) =>
		fc.tuple(
			...players.map((player) =>
				fc.record({
					player: fc.constant(player),
					kind: fc.constantFrom(...REQUESTS),
					until: fc.constantFrom(27, 40),
					status: fc.constantFrom("open", "open", "met", "refused"),
				}),
			),
		),
	);
	const benches = subset(RIVALS).chain((teams) =>
		fc.tuple(
			...teams.map((team) =>
				fc.integer({ min: 0, max: 40 }).map((day) => benchOffer(team, day)),
			),
		),
	);
	const careers = fc.record({
		received,
		own,
		free,
		requests,
		benches,
		day: fc.constantFrom(-1, 0, 3, 60),
		sacked: fc.boolean(),
	});

	it("is what each system says can be answered, once and in order", async () => {
		await fc.assert(
			fc.property(careers, ({ day, sacked, ...matters }) => {
				game.restore(opened);
				onDay(game, day);
				seed(game, {
					offers: [...matters.received, ...matters.own, ...matters.free],
					requests: matters.requests,
					benches: matters.benches,
				});
				if (sacked)
					change(game, {
						sacked: { season: 2026, reason: "trust" as never },
					});
				const mail = mailOf(game);

				const open = game.query("career.offers", {}) as unknown as CareerOffers;
				const expected = open.map(({ offerId }) => offerId as string);
				if (!sacked) {
					const home = game.query(
						"career.overview",
						{},
					) as unknown as CareerOverview;
					for (const { player, kind } of home.requests ?? [])
						expected.push(`${kind} ${player}`);
					for (const { offerId, from, status } of negotiationsOf(game))
						if (
							status === "your-turn" ||
							(from !== "forge" && status === "waiting")
						)
							expected.push(offerId);
				}
				expect(mattersIn(mail)).toEqual(expected.sort());

				// Each matter has its own message, but those that go together.
				const ids = mail.map(({ id }) => id);
				expect(new Set(ids).size).toBe(ids.length);
				const wanted = mail.flatMap((message) =>
					message.kind === "offers" ? [message.player] : [],
				);
				expect(new Set(wanted).size).toBe(wanted.length);

				const days = daysOf(mail).map((until) => until ?? Infinity);
				expect(days).toEqual([...days].sort((a, b) => (a < b ? -1 : 1)));
			}),
		);
	});

	it("is what the commands take, and nothing else", async () => {
		await fc.assert(
			fc.property(received, requests, (offers, asked) => {
				game.restore(opened);
				seed(game, { offers, requests: asked });
				const ready = game.session();
				const waiting = new Set(mattersIn(mailOf(game)));
				const isTaken = (kind: string, payload: object) => {
					game.restore(ready);
					const done = game.attempt(kind, payload);
					return done.ok || done.error.code !== "wrong-action";
				};
				for (const { offerId, kind } of negotiationsOf(game)) {
					// Nobody can refuse a clause, but he can go at once.
					const answer = kind === "buyout" ? "sell" : "reject";
					expect(isTaken("market.answer", { offerId, answer })).toBe(
						waiting.has(offerId),
					);
				}
				for (const { player, kind } of asked)
					expect(
						isTaken("market.answerRequest", { player, answer: "reject" }),
					).toBe(waiting.has(`${kind} ${player}`));
			}),
		);
	});

	it("without a club, is only the offers for the manager", () => {
		seed(game, {
			offers: [{ from: "shoal", to: "forge", player: "forge-sub" }],
			requests: [{ player: "forge-mid" }],
			benches: [benchOffer("shoal", 9)],
		});
		expect(mailOf(game)).toHaveLength(3);
		change(game, { sacked: { season: 2026, reason: "trust" as never } });
		expect(mailOf(game)).toEqual([
			{
				kind: "bench",
				id: "offer-2026-0-shoal",
				offerId: "offer-2026-0-shoal",
				club: "shoal",
				day: 8,
			},
		]);
	});

	it("is nothing before the career", () => {
		expect(careerCore().query("career.waitingMail", {})).toEqual([]);
	});
});

describe("one matter, one message (E2)", () => {
	const forSub = (from: string, fee: number, kind = "transfer") => ({
		from,
		to: "forge",
		player: "forge-sub",
		fee,
		kind,
	});

	it("keeps the message of an offer from one round to the next", () => {
		enrich(game, "shoal");
		offerBy(game, {
			from: "shoal",
			player: "forge-sub",
			fee: 1_000,
			salary: 900_000,
			years: 2,
		} as Parameters<typeof offerBy>[1]);
		const [before] = mailOf(game);
		const { buyout = 0 } = contractIn(game, "forge-sub") ?? {};
		game.send("market.answer", {
			offerId: negotiationOf(game, "forge-sub", "shoal")?.offerId,
			answer: "negotiate",
			fee: buyout,
		});
		const [after, ...others] = mailOf(game);
		expect(others).toEqual([]);
		expect(after?.id).toBe(before?.id);
		expect(after).toMatchObject({ kind: "offers", club: "shoal" });
		expect(after?.kind === "offers" && after.fee).toBeGreaterThan(1_000);
	});

	it("keeps the message of a counter from one round to the next", () => {
		const bid = { player: "breakwater-sub", fee: 0, salary: 20_000, years: 2 };
		const [{ ask: fee = 0 } = {}] = answersIn(game.send("market.offer", bid));
		const [asked] = mailOf(game);
		expect(asked).toMatchObject({
			kind: "counter",
			by: "club",
			club: "breakwater",
			player: "breakwater-sub",
			amount: fee,
		});
		game.send("market.offer", { ...bid, fee });
		expect(mailOf(game)).toMatchObject([
			{ kind: "counter", id: asked?.id, by: "player" },
		]);
	});

	it("tells the highest offer for a player and how many more there are", () => {
		seed(game, {
			offers: [
				forSub("shoal", 5_000),
				forSub("breakwater", 9_000),
				forSub("sunspoke", 7_000),
			],
		});
		expect(mailOf(game)).toMatchObject([
			{
				kind: "offers",
				player: "forge-sub",
				club: "breakwater",
				fee: 9_000,
				clause: false,
				offers: [
					"market-2026-0-breakwater-forge-sub",
					"market-2026-0-shoal-forge-sub",
					"market-2026-0-sunspoke-forge-sub",
				],
			},
		]);
	});

	it("tells the clause paid with another offer open, by the nearest day", () => {
		startLater(game);
		seed(game, {
			offers: [forSub("shoal", 5_000), forSub("breakwater", 9_000, "buyout")],
		});
		const days = negotiationsOf(game).map(({ day }) => day ?? Infinity);
		const [closing = 0, clause = 0] = days;
		expect(clause).toBeLessThan(closing);
		expect(mailOf(game)).toMatchObject([
			{ club: "breakwater", fee: 9_000, clause: true, day: clause },
		]);
	});

	it("tells the day of a lower offer that closes first", () => {
		startLater(game);
		seed(game, {
			offers: [forSub("shoal", 9_000), forSub("breakwater", 5_000, "buyout")],
		});
		const days = negotiationsOf(game).map(({ day }) => day ?? Infinity);
		const [highest = 0, lower = 0] = days;
		expect(lower).toBeLessThan(highest);
		expect(mailOf(game)).toMatchObject([
			{ club: "shoal", fee: 9_000, clause: false, day: lower },
		]);
	});

	it("tells the same request of the same day once, until all are over", () => {
		const three = MINE.map((player) => ({ player }));
		seed(game, { requests: three });
		const [asked] = mailOf(game);
		expect(asked).toMatchObject({ asks: "renew", players: MINE, day: 27 });
		seed(game, {
			requests: three.map((request, i) =>
				i < 2 ? { ...request, status: "met" } : request,
			),
		});
		expect(mailOf(game)).toEqual([{ ...asked, players: ["forge-mid"] }]);
		seed(game, {
			requests: three.map((request) => ({ ...request, status: "met" })),
		});
		expect(mailOf(game)).toEqual([]);
	});

	it("keeps apart other requests, and those of another day", () => {
		seed(game, {
			requests: [
				{ player: "forge-top" },
				{ player: "forge-sub", kind: "minutes" },
				{ player: "forge-mid", until: 40 },
			],
		});
		expect(mailOf(game)).toHaveLength(3);
	});

	it("tells each club that wants the manager on its own", () => {
		seed(game, {
			benches: [benchOffer("shoal", 9), benchOffer("sunspoke", 5)],
		});
		expect(mailOf(game)).toMatchObject([
			{ kind: "bench", club: "sunspoke", day: 4 },
			{ kind: "bench", club: "shoal", day: 8 },
		]);
	});
});

describe("the last day to answer", () => {
	it("is the same for a club that wants the manager and a request", () => {
		const { day } = game.query("season.overview", {});
		const today = Number(day);
		seed(game, {
			requests: [{ player: "forge-sub", kind: "minutes", until: today }],
			benches: [benchOffer("shoal", today + 1)],
		});
		expect(daysOf(mailOf(game))).toEqual([today, today]);
		const [open] = game.query("career.offers", {}) as unknown as CareerOffers;
		expect(open?.until).toBe(today);
		const play = (on: number) => {
			while (game.query("season.overview", {}).day === on) {
				const pending = game.season()?.season?.pending;
				if (pending) game.send("season.simulateSeries", { series: pending });
				else game.send("season.playDay", { day: on });
			}
			return mailOf(game).map(({ kind }) => kind);
		};
		expect(play(today)).toEqual(["requests", "bench"]);
		const next = Number(game.query("season.overview", {}).day);
		expect(play(next)).toEqual([]);
	});
});

describe("staff who ask for more", () => {
	it.each([
		["a free psychologist", "kit", { role: "psychologist" }, null, true],
		[
			"another club's assistant",
			"gus",
			{ role: "analyst", slot: 1 },
			"shoal",
			false,
		],
	])("%s, while there is a round left", (_, staff, post, club, stays) => {
		const hiring = staffMarket();
		hiring.send("staff.offer", { staff, post, salary: 1, years: 2 });
		const asked = [{ kind: "counter", staff, club }];
		expect(mailOf(hiring)).toMatchObject(asked);
		closeWindows(hiring);
		expect(mailOf(hiring)).toMatchObject(stays ? asked : []);
	});
});

describe("the order (E4)", () => {
	it("is the nearest day first, the oldest in a tie and no day last", () => {
		seed(game, {
			offers: [
				{
					from: "forge",
					to: "forge",
					player: "forge-bot",
					kind: "renew",
					status: "open",
					asks: { by: "player", amount: 300_000 },
				},
			],
			requests: [
				{ player: "forge-mid", until: 27 },
				{ player: "forge-top", kind: "leave", until: 27 },
				{ player: "forge-sub", until: 12 },
			],
			benches: [benchOffer("shoal", 20)],
		});
		const mail = mailOf(game);
		expect(daysOf(mail)).toEqual([12, 19, 27, 27, null]);
		expect(mattersIn(mail.slice(2, 3))).toEqual(["renew forge-mid"]);
		expect(mail.at(-1)).toMatchObject({ kind: "counter", by: "player" });
	});
});

describe("what does not write (N1 to N3)", () => {
	it("what the manager sees as they do it (N1)", () => {
		// The club refuses at once, or he signs: there is nothing left to say.
		const low = { player: "breakwater-sub", fee: 0, salary: 20_000, years: 2 };
		game.send("market.offer", low);
		expect(mailOf(game)).toHaveLength(1);
		game.send("market.offer", low);
		game.send("market.offer", low);
		expect(negotiationsOf(game)).toMatchObject([{ status: "closed" }]);
		expect(mailOf(game)).toEqual([]);

		const renewal = { player: "forge-mid", fee: 0, salary: 20_000, years: 3 };
		const { ask: salary } =
			answersIn(game.send("market.offer", renewal)).at(-1) ?? {};
		game.send("market.offer", { ...renewal, salary });
		expect(contractIn(game, "forge-mid")?.untilSeason).toBe(2028);
		expect(mailOf(game)).toEqual([]);

		game.send("contract.release", { player: "forge-sub" });
		expect(mailOf(game)).toEqual([]);
	});

	it("a free agent who is thinking, but one who asks for more does (N1)", () => {
		const free = {
			from: "forge",
			to: null,
			player: "shoal-sub",
			kind: "sign",
		};
		seed(game, { offers: [{ ...free, status: "interested" }] });
		expect(mailOf(game)).toEqual([]);
		const asks = { by: "player", amount: 300_000 };
		seed(game, { offers: [{ ...free, status: "open", asks }] });
		expect(mailOf(game)).toMatchObject([
			{ kind: "counter", by: "player", club: null, player: "shoal-sub" },
		]);
	});

	it("what other clubs do, which the news tell (N2)", () => {
		seed(game, {
			offers: [
				{
					from: "breakwater",
					to: "shoal",
					player: "shoal-top",
					status: "open",
				},
				{
					from: "sunspoke",
					to: null,
					player: "shoal-sub",
					kind: "sign",
					status: "interested",
				},
			],
		});
		game.move({
			type: "market.transferred",
			player: "shoal-top",
			from: "shoal",
			to: "breakwater",
			fee: 0,
		});
		expect(mailOf(game)).toEqual([]);
	});
});
