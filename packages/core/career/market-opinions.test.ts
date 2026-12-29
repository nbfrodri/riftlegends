import {
	MAX_ROUNDS,
	type PlayerPersonality,
	type PlayerRequest,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import type { Fact } from "./career.fixtures";
import {
	answersIn,
	careerOf,
	change,
	contractIn,
	type MarketGame,
	marketCareer,
	marketOf,
	negotiationOf,
	offerBy,
	onDay,
	sign,
	teamOf,
} from "./market.fixtures";
import {
	clubOverview,
	negotiationsOf,
	opinionsOf,
} from "./market-views.fixtures";
import { ask } from "./request-wishes";

// Plan 17, U1 to U4 (#1620): what a player says of the offers under way and
// of what he asks for. Each answer is checked against what its command does.

const SUB = "shoal-sub" as PlayerRequest["player"];
type Offer = Parameters<typeof offerBy>[1];
const low: Offer = {
	from: "forge",
	player: SUB,
	fee: 0,
	salary: 20_000,
	years: 2,
};

interface Component {
	readonly factor: string;
	readonly weight: number;
	readonly points: number;
}
const componentsIn = (facts: readonly Fact[], by = "player") =>
	facts.find((fact) => fact.by === by)?.components as unknown as Component[];
/** The step of a component as the contract tab tells it (#1885). */
const stepOf = (points: number) => {
	const size = points < 0 ? -points : points;
	const step = size >= 9 ? 3 : size >= 4 ? 2 : size >= 1 ? 1 : 0;
	return points < 0 ? -step : step;
};
const steps = (components: readonly Component[]) =>
	components.map(({ factor, weight, points }) => ({
		factor,
		weight,
		effect: stepOf(points),
	}));

/** Shoal's career with an offer of Forge's for its substitute. */
function received(
	terms: Partial<Offer> = {},
	options: { personality?: PlayerPersonality } = {},
) {
	const game = marketCareer({ ...options, team: "shoal" });
	const facts = offerBy(game, { ...low, ...terms });
	return { game, facts };
}
/** The same, with the salary he asks for: he wants to go. */
function wanted(
	terms: Partial<Offer> = {},
	options: { personality?: PlayerPersonality } = {},
) {
	const { facts } = received(terms, options);
	const salary = answersIn(facts).at(-1)?.ask ?? low.salary;
	return received({ ...terms, salary }, options);
}
const offerIn = (game: MarketGame) => {
	const [offer] = opinionsOf(game, SUB).received;
	if (!offer) throw new Error("no offer");
	return offer;
};
const answer = (game: MarketGame, answers: object) =>
	game.attempt("market.answer", {
		offerId: negotiationOf(game, SUB)?.offerId,
		...answers,
	});

const wrong = { ok: false, error: { code: "wrong-action", params: {} } };
/** The first half of a day is played, and nothing can be answered. */
function halt(game: MarketGame) {
	const { season } = careerOf(game);
	change(game, { season: { ...season, dayLog: {} as never } });
}
/** He has been at his club since `year`, which ties him to it. */
const joined = (game: MarketGame, year: number) =>
	change(game, {
		market: { ...careerOf(game).market, joined: { [SUB]: year } },
	});
/** The offer for him, as if it were in `round`. */
function atRound(game: MarketGame, round: number) {
	const { market } = careerOf(game);
	change(game, {
		market: {
			...market,
			negotiations: market.negotiations.map((offer) => ({ ...offer, round })),
		},
	});
	return { game };
}

describe("an offer for a player of the user's", () => {
	it.each([
		["wants more", received],
		["wants it", wanted],
	])("tells what he answered when he %s", (_, make) => {
		const { game, facts } = make();
		const [answered] = answersIn(facts);
		const { opinion, offerId } = offerIn(game);
		expect(offerId).toBe(negotiationOf(game, SUB)?.offerId);
		expect(opinion).toEqual({
			answer: answered?.answer,
			ask: answered?.ask ?? null,
			reasons: steps(componentsIn(facts)),
		});
	});

	it("shows the club that offers, not the user's", () => {
		const { game } = received();
		const { club } = offerIn(game);
		expect(club.rival).toMatch(/^forge-/);
		expect(club.seasons).toBe(0);
	});

	it("tells every offer apart", () => {
		const { game } = received();
		offerBy(game, { ...low, from: "breakwater", salary: 40_000 });
		expect(
			opinionsOf(game, SUB).received.map(({ offerId }) => offerId),
		).toEqual(
			negotiationsOf(game)
				.filter(({ to }) => to === "shoal")
				.map(({ offerId }) => offerId),
		);
	});

	it.each([
		["wants it", () => wanted(), true],
		["does not want it", () => received(), false],
		["is loyal", () => wanted({}, { personality: "loyal" }), false],
		[
			"already was",
			() => {
				const made = wanted();
				const { market } = careerOf(made.game);
				change(made.game, { market: { ...market, unsettled: [low.player] } });
				return made;
			},
			false,
		],
	])("says if refusing upsets him when he %s", (_, make, upsets) => {
		const { game } = make();
		expect(offerIn(game).upsets).toBe(upsets);
		const before = careerOf(game).market.unsettled.length;
		expect(answer(game, { answer: "reject" }).ok).toBe(true);
		expect(careerOf(game).market.unsettled.length).toBe(
			before + (upsets ? 1 : 0),
		);
	});

	it("a clause that is paid cannot be refused", () => {
		const game = marketCareer({ team: "shoal" });
		sign(game, SUB, { buyout: 2_000 });
		offerBy(game, { ...low, fee: 9_000 });
		expect(offerIn(game).upsets).toBeNull();
		expect(answer(game, { answer: "reject" }).ok).toBe(false);
		expect(offerIn(game).sale.refusal).toBeNull();
	});

	it("says what the club has left once he is sold", () => {
		const { game } = wanted({ fee: 1_000 });
		const before = clubOverview(game).limits;
		const salary = contractIn(game, SUB)?.salary ?? 0;
		const { sale } = offerIn(game);
		expect(sale.refusal).toBeNull();
		expect(sale.limits.transfers).toBe(before.transfers + 1_000);
		expect(sale.limits.wages).toBe(before.wages + salary);
		expect(sale.limits.roster.players).toBe(before.roster.players - 1);
		expect(answer(game, { answer: "sell" }).ok).toBe(true);
		expect(teamOf(game, SUB)).toBe("forge");
		expect(clubOverview(game).limits).toEqual(sale.limits);
	});

	it("says why he cannot be sold now, as the command does", () => {
		const { game } = wanted();
		onDay(game, 60);
		const { refusal } = offerIn(game).sale;
		expect(refusal).toEqual({ code: "window-closed", params: {} });
		expect(answer(game, { answer: "sell" })).toEqual({
			ok: false,
			error: refusal,
		});
	});

	it("says that nothing can be answered with a day half played", () => {
		const { game } = wanted();
		halt(game);
		expect(offerIn(game).sale.refusal).toEqual(wrong.error);
		expect(answer(game, { answer: "sell" })).toMatchObject(wrong);
	});

	// Sent for one dollar more, which the club that offers can pay.
	it.each([
		["wants it", () => wanted(), "sells", "forge"],
		["wants more", () => received(), "ifPaid", "forge"],
		[
			"can only ask for more once more",
			() => atRound(received().game, 2),
			"lastRound",
			"shoal",
		],
		[
			"does not want to go",
			() => {
				const made = received();
				joined(made.game, 1990);
				return made;
			},
			"refuses",
			"shoal",
		],
		[
			"does not want to go, nor in the last round",
			() => {
				const made = atRound(received().game, 2);
				joined(made.game, 1990);
				return made;
			},
			"refuses",
			"shoal",
		],
	])(
		"says what asking for more leads to when he %s",
		(_, make, raise, club) => {
			const { game } = make();
			sign(game, SUB, { buyout: 90_000 });
			expect(offerIn(game).raise).toBe(raise);
			const done = answer(game, { answer: "negotiate", fee: 1 });
			expect(done.ok).toBe(true);
			expect(teamOf(game, SUB)).toBe(club);
			// Paid what they ask for, his no ends it: he can no longer be sold.
			expect(opinionsOf(game, SUB).received).toEqual([]);
		},
	);

	it("there is no asking for more in the last round, nor of a clause", () => {
		expect(offerIn(atRound(wanted().game, MAX_ROUNDS).game).raise).toBeNull();
		const game = marketCareer({ team: "shoal" });
		sign(game, SUB, { buyout: 2_000 });
		offerBy(game, { ...low, fee: 9_000 });
		expect(offerIn(game).raise).toBeNull();
	});

	it("is gone once it is answered", () => {
		const { game } = received();
		answer(game, { answer: "reject" });
		expect(opinionsOf(game, SUB).received).toEqual([]);
	});
});

describe("the user's last offer", () => {
	const send = (game: MarketGame, terms: object) =>
		game.send("market.offer", {
			player: SUB,
			fee: 0,
			salary: 20_000,
			years: 2,
			...terms,
		});
	const own = (game: MarketGame, player: string = SUB) =>
		opinionsOf(game, player).own;

	it("says nothing of him while his club has not agreed", () => {
		const game = marketCareer();
		expect(own(game)).toBeNull();
		for (let round = 1; round <= MAX_ROUNDS; round++) {
			expect(answersIn(send(game, {})).map(({ by }) => by)).toEqual(["club"]);
			expect(own(game)).toEqual({
				offerId: negotiationOf(game, SUB)?.offerId,
				opinion: null,
				met: round < MAX_ROUNDS ? "asksHim" : null,
			});
		}
		// Sold to another since, he was not asked either.
		game.move({ type: "contract.released", player: SUB, team: "shoal" });
		expect(own(game)?.opinion).toBeNull();
	});

	it("his figure is the one he would take today", () => {
		const game = marketCareer();
		const fee = answersIn(send(game, {})).at(-1)?.ask ?? 0;
		const first = answersIn(send(game, { fee })).at(-1)?.ask ?? 0;
		expect(own(game)?.met).toBe("signs");
		joined(game, 2024);
		const now = own(game)?.opinion?.ask ?? 0;
		expect(now).toBeGreaterThan(first);
		expect(negotiationsOf(game)).toMatchObject([
			{ asks: { by: "player", amount: now }, status: "your-turn" },
		]);
		const before = game.session();
		send(game, { fee, salary: first });
		expect(teamOf(game, SUB)).toBe("shoal");
		game.restore(before);
		send(game, { fee, salary: now });
		expect(teamOf(game, SUB)).toBe("forge");
	});

	it("who would take the last offer now asks for no more than that", () => {
		const game = marketCareer();
		const fee = answersIn(send(game, {})).at(-1)?.ask ?? 0;
		send(game, { fee, salary: 150_000 });
		sign(game, SUB, { salary: 20_000 });
		change(game, {
			market: { ...careerOf(game).market, treatment: { [SUB]: -9 } },
		});
		expect(own(game)).toMatchObject({
			opinion: { answer: "counter", ask: 150_000 },
			met: "signs",
		});
		send(game, { fee, salary: 150_000 });
		expect(teamOf(game, SUB)).toBe("forge");
	});

	it("who would come no more asks for nothing", () => {
		const game = marketCareer();
		const fee = answersIn(send(game, {})).at(-1)?.ask ?? 0;
		send(game, { fee });
		joined(game, 1990);
		expect(own(game)).toMatchObject({
			opinion: { answer: "reject", ask: null },
			met: null,
		});
		expect(negotiationsOf(game)).toMatchObject([
			{ asks: null, status: "closed" },
		]);
	});

	it("who left the club that was asked asks for nothing", () => {
		const game = marketCareer();
		const fee = answersIn(send(game, {})).at(-1)?.ask ?? 0;
		send(game, { fee });
		game.move({ type: "contract.released", player: SUB, team: "shoal" });
		expect(own(game)).toMatchObject({ opinion: null, met: null });
		expect(negotiationsOf(game)).toMatchObject([
			{ asks: null, status: "closed" },
		]);
	});

	it("his club asks for its price of today, before he is asked", () => {
		const game = marketCareer();
		const fee = answersIn(send(game, {})).at(-1)?.ask ?? 0;
		send(game, { fee });
		const { buyout = 0 } = contractIn(game, SUB) ?? {};
		sign(game, SUB, { untilSeason: 2028, buyout: buyout * 9 });
		const [offer] = negotiationsOf(game);
		expect(offer?.asks?.by).toBe("club");
		expect(offer?.asks?.amount).toBeGreaterThan(fee);
		expect(own(game)).toMatchObject({ opinion: null, met: "asksHim" });
		expect(answersIn(send(game, { fee: offer?.asks?.amount }))[0]).toEqual({
			by: "club",
			answer: "accept",
		});
	});

	it("a free agent given what he asks for still chooses", () => {
		const game = marketCareer({ free: true, personality: "mercenary" });
		const terms = { years: 3, salary: 20_000 };
		const ask = answersIn(send(game, terms)).at(-1)?.ask;
		expect(ask).toBeTruthy();
		expect(own(game)?.met).toBe("chooses");
		expect(answersIn(send(game, { ...terms, salary: ask }))).toEqual([
			{ by: "player", answer: "interested" },
		]);
		expect(own(game)?.met).toBeNull();
	});

	it("tells what he asks for and why, until he signs", () => {
		const game = marketCareer();
		const fee = answersIn(send(game, {})).at(-1)?.ask ?? 0;
		const facts = send(game, { fee });
		const salary = answersIn(facts).at(-1)?.ask ?? 0;
		expect(salary).toBeGreaterThan(20_000);
		expect(own(game)?.opinion).toEqual({
			answer: "counter",
			ask: salary,
			reasons: steps(componentsIn(facts)),
		});
		expect(own(game)?.met).toBe("signs");
		send(game, { fee, salary });
		expect(teamOf(game, SUB)).toBe("forge");
		expect(own(game)).toBeNull();
	});

	it("a renewal he turns down for good is a no", () => {
		const game = marketCareer();
		const renewal = { player: "forge-sub", years: 3 };
		for (let round = 1; round < MAX_ROUNDS; round++) send(game, renewal);
		const facts = send(game, renewal);
		expect(answersIn(facts)).toEqual([{ by: "player", answer: "reject" }]);
		expect(own(game, "forge-sub")?.opinion).toEqual({
			answer: "reject",
			ask: null,
			reasons: steps(componentsIn(facts)),
		});
	});

	it("a free agent is interested, also once the offer is taken back", () => {
		const game = marketCareer({ free: true });
		const facts = send(game, {});
		expect(answersIn(facts)).toEqual([{ by: "player", answer: "interested" }]);
		const interested = {
			answer: "interested",
			ask: null,
			reasons: steps(componentsIn(facts)),
		};
		expect(own(game)?.opinion).toEqual(interested);
		game.send("market.withdraw", { offerId: own(game)?.offerId });
		expect(own(game)?.opinion).toEqual(interested);
	});
});

describe("a request", () => {
	const TOP = "forge-top" as PlayerRequest["player"];
	/** The top asks for something; unsettled or not. */
	function asking(kind: PlayerRequest["kind"], unsettled = false) {
		const game = marketCareer();
		const { market } = careerOf(game);
		change(game, {
			market: {
				...market,
				unsettled: unsettled ? [TOP] : [],
				requests: [{ player: TOP, kind, window: 0, until: 28, status: "open" }],
			},
		});
		return game;
	}
	it("explains a neutral ambition only when loyalty removed a penalty", () => {
		const game = marketCareer({ personality: "loyal" });
		const { career, season } = marketOf(game);
		const { content } = season;
		const players = content.content.players.map((p) => ({ ...p, level: 10 }));
		const weak = { ...content, content: { ...content.content, players } };
		const market = careerOf(asking("renew")).market;
		change(game, { market });
		expect(requestIn(game)).not.toHaveProperty("ignoredAmbition");
		change(game, {
			season: { ...career.season, season: { ...season, content: weak } },
		});
		const view = requestIn(game);
		expect(view?.reasons.find((r) => r.factor === "ambition")?.effect).toBe(0);
		expect(view).toHaveProperty("ignoredAmbition", true);
	});

	const requestIn = (game: MarketGame) => opinionsOf(game, TOP).request;
	const deny = (game: MarketGame) =>
		game.attempt("market.answerRequest", { player: TOP, answer: "reject" });

	it.each([
		["leave", false, true],
		["leave", true, false],
		["renew", false, false],
	] as const)(
		"to %s, unsettled %s, a no upsets him: %s",
		(kind, was, upsets) => {
			const game = asking(kind, was);
			expect(requestIn(game)).toMatchObject({ upsets, refusal: null });
			const before = careerOf(game).market.unsettled.length;
			expect(deny(game).ok).toBe(true);
			expect(careerOf(game).market.unsettled.length - before).toBe(
				upsets ? 1 : 0,
			);
		},
	);

	it("cannot be answered with a day half played", () => {
		const game = asking("leave");
		halt(game);
		expect(requestIn(game)?.refusal).toEqual(wrong.error);
		expect(deny(game)).toMatchObject(wrong);
	});

	it("tells the reasons it was made with", () => {
		const game = marketCareer();
		const { market } = careerOf(game);
		change(game, { market: { ...market, unsettled: [TOP] } });
		expect(opinionsOf(game, TOP).request).toBeNull();
		const asked = ask(marketOf(game), null);
		change(game, asked.career);
		const fact = asked.facts.find(({ player }) => player === TOP) as unknown as
			| { until: number; components: Component[] }
			| undefined;
		expect(opinionsOf(game, TOP).request).toEqual({
			kind: "leave",
			until: fact?.until,
			refusal: null,
			upsets: false,
			reasons: steps(fact?.components ?? []),
		});
		game.send("market.answerRequest", { player: TOP, answer: "reject" });
		expect(opinionsOf(game, TOP).request).toBeNull();
	});
});

describe("who has nothing to say", () => {
	it("is nobody without a club, or whom the season does not play", () => {
		const game = marketCareer();
		const ask = (player: string) => game.query("market.opinions", { player });
		expect(ask("nobody")).toBeNull();
		expect(ask(SUB)).toEqual({ received: [], own: null, request: null });
		change(game, { sacked: {} as never });
		expect(ask(SUB)).toBeNull();
	});
});
