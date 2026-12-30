import type { OpenPromise } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import type { Fact } from "../career.fixtures";
import {
	careerOf as anyCareer,
	contractIn,
	enrich,
	marketOf,
	negotiationOf,
	offerBy,
	sign,
	spend,
} from "../market.fixtures";
import { clubFinances, seasonWages } from "../market-budget";
import { everyone, playerIn } from "../market-people";
import { fairSalary, valueIn } from "../market-value";
import { careerOf, change } from "../prestige.fixtures";
import { dayOf } from "../waiting";
import {
	type AskedGame,
	answer,
	askedAbout,
	askedBy,
	askedCareer,
	askNow,
	openOf,
	reopen,
	settledIn,
	step,
	stepUntil,
	take,
	tells,
	typesOf,
} from "./cycle.fixtures";
import type { Commitment, Option } from "./shape";

// Promises settled by the career's facts (plan 55, P1 to P4; #2088).

const SUB = "forge-sub";
/** Only so that a question has a situation. Nothing brings it. */
const ROW = [
	askedBy("objectiveMissed", {
		when: { event: "objectiveMissed", all: ["inDanger"] },
	}),
];

const pay = (share: number) => [
	{ kind: "transfers" as const, share, season: "next" as const },
];
const word = (kind: Commitment["kind"]): Omit<Option, "id"> => ({
	later: { promise: { kind }, kept: pay(200), broken: pay(-300) },
});

const market = (game: AskedGame) => game as never;
const today = (game: AskedGame) => dayOf(careerOf(game).career.season);
const pending = (game: AskedGame) => careerOf(game).career.dilemmas.promises;
const progress = (game: AskedGame) =>
	game.query("career.promises", {}) as unknown as OpenPromise[];
const untilSettled = (game: AskedGame) =>
	stepUntil(game, tells("dilemma.settled"));
const lines = (facts: readonly Fact[]) =>
	facts
		.filter(({ type }) => type === "finance.adjusted")
		.map(({ season, kind, amount, dilemma }) => ({
			...{ season, kind, dilemma },
			sign: Number(amount) > 0 ? 1 : -1,
		}));

const free = (game: AskedGame, player: string) =>
	game.move({
		type: "contract.released",
		player,
		team: player.split("-")[0],
	});

/** Everything told of `id` until the next season, once all it hung on is over. */
function settledInAll(game: AskedGame, id: string) {
	const { year } = careerOf(game).season;
	stepUntil(game, () => careerOf(game).season.year === year + 1);
	return settledIn(game.told).filter((row) => row.id === id);
}

/** Rests on the days of the market up to `day`. */
function restUntil(game: AskedGame, day: number) {
	while (today(game) < day) step(game);
	expect(today(game)).toBe(day);
}

describe("a place in the split (P1)", () => {
	const place = word("place");
	const asked = (level: number) => {
		const game = askedCareer({ level, rows: ROW, sacking: false });
		const { career } = careerOf(game);
		change(game, {
			objectives: career.objectives.map((objective) =>
				objective.kind === "placement"
					? { ...objective, target: "notLast" as const }
					: objective,
			),
		});
		return game;
	};

	it.each([
		["kept", 100, 1],
		["broken", 0, -1],
	] as const)("is %s once, with the split", (outcome, level, sign) => {
		const game = asked(level);
		const { id } = take(game, place);
		expect(progress(game)).toMatchObject([
			{ dilemma: id, on: { kind: "place" }, objective: "rift-league/spring" },
		]);
		const facts = untilSettled(game);
		expect(typesOf(facts)).toContain("career.objectiveResolved");
		expect(settledIn(facts)).toEqual([{ id, outcome }]);
		expect(lines(facts)).toEqual([
			{ season: 2027, kind: "transfers", dilemma: id, sign },
		]);
		expect(progress(game)).toEqual([]);
		expect(settledInAll(game, id)).toHaveLength(1);
	});
});

describe("the wages under the cap again (D5)", () => {
	const cuts: Omit<Option, "id"> = {
		effects: [{ kind: "wageCap", share: 400, until: "splitWindow" }],
		later: { promise: { kind: "wagesUnderCap" }, broken: pay(-1000) },
	};
	const money = (game: AskedGame) => {
		const club = clubFinances(marketOf(market(game)), "forge");
		if (!club) throw new Error("no budget");
		return { cap: club.wageCap, wages: seasonWages(club).value };
	};
	/** Forge pays more than its cap even with the raise, and promises to cut. */
	function overCap() {
		const game = askedCareer({ rows: ROW, sacking: false });
		const before = money(game);
		spend(market(game), "forge", before.cap - before.wages + 1_000_000);
		const { id, facts } = take(game, cuts);
		return { game, id, facts, cap: before.cap };
	}
	const cut = (game: AskedGame) =>
		sign(market(game), "forge-mid", { salary: 60_000 });

	it("raises the cap until the window between splits closes", () => {
		const { game, id, facts, cap } = overCap();
		expect(facts.at(-1)).toMatchObject({
			...{ type: "finance.adjusted", kind: "wageCap", until: 39 },
		});
		const raise = Number(facts.at(-1)?.amount);
		expect(money(game).cap).toBe(cap + raise);
		restUntil(game, 39);
		expect(money(game).cap).toBe(cap + raise);
		expect(progress(game)).toMatchObject([
			{
				dilemma: id,
				day: 39,
				progress: { value: money(game).wages, goal: cap },
			},
		]);
		const after = stepUntil(game, tells("finance.adjusted"));
		expect(money(game).cap).toBe(cap);
		expect(
			after.filter(({ type }) => type === "finance.adjusted")[0],
		).toMatchObject({ kind: "wageCap", amount: -raise, dilemma: id });
	});

	it("is kept on the last day, once", () => {
		const { game, id } = overCap();
		restUntil(game, 39);
		cut(game);
		expect(settledIn(untilSettled(game))).toEqual([{ id, outcome: "kept" }]);
		expect(settledInAll(game, id)).toHaveLength(1);
		const returned = game.told.filter(
			({ type, kind }) => type === "finance.adjusted" && kind === "wageCap",
		);
		expect(returned).toHaveLength(2);
	});

	it("is broken if they do not fit the cap without the raise", () => {
		const { game, id, cap } = overCap();
		restUntil(game, 39);
		const { wages } = money(game);
		const { salary = 0 } = contractIn(market(game), "forge-mid") ?? {};
		// One dollar over the cap, well under the raised one.
		sign(market(game), "forge-mid", { salary: salary - (wages - cap) + 1 });
		const facts = untilSettled(game);
		expect(settledIn(facts)).toEqual([{ id, outcome: "broken" }]);
		expect(lines(facts)).toEqual([
			{ season: 2026, kind: "wageCap", dilemma: id, sign: -1 },
			{ season: 2027, kind: "transfers", dilemma: id, sign: -1 },
		]);
	});

	it("gives the raise back in the club the user has left", () => {
		const { game, cap } = overCap();
		change(game, { team: "shoal" });
		restUntil(game, 39);
		const facts = stepUntil(game, tells("finance.adjusted"));
		expect(lines(facts)).toHaveLength(1);
		expect(money(game).cap).toBe(cap);
	});

	it("saves both, and reads the same back", () => {
		const { game } = overCap();
		const same = () => {
			const back = reopen(game).career;
			const { career } = careerOf(game);
			expect(back?.dilemmas).toEqual(career.dilemmas);
			expect(back?.finances).toEqual(career.finances);
		};
		same();
		untilSettled(game);
		same();
	});

	it("can no longer be promised once that window has closed", () => {
		const game = askedCareer({ rows: ROW, sacking: false });
		stepUntil(game, () => today(game) > 39);
		expect(() => take(game, cuts)).toThrow("not possible");
	});

	it("cannot be chosen if that window closed since it was asked", () => {
		const game = askedCareer({ rows: ROW, sacking: false });
		restUntil(game, 39);
		const id = askNow(game, [{ ...cuts, id: "yes" }, { id: "no" }]);
		stepUntil(game, () => today(game) > 39);
		expect(openOf(game).options[0]?.blocked).toBe("window");
		expect(game.attempt("dilemma.answer", { id, option: "yes" })).toMatchObject(
			{ ok: false, error: { code: "window-closed" } },
		);
	});
});

describe("no signings in a window", () => {
	const quiet = word("noSignings");
	const offer = (game: AskedGame, player: string) => {
		enrich(market(game), "forge");
		return game.attempt("market.offer", {
			...{ player, fee: 0, salary: 900_000, years: 2 },
		});
	};
	it("cannot be broken: the offer is refused", () => {
		const game = askedAbout([], ROW);
		free(game, "shoal-sub");
		take(game, quiet);
		expect(offer(game, "shoal-sub")).toMatchObject({
			ok: false,
			error: { code: "promised-no-signings" },
		});
		expect(offer(game, "shoal-top")).toMatchObject({
			error: { code: "promised-no-signings" },
		});
	});

	it("still renews, and covers an empty position", () => {
		const game = askedAbout([], ROW);
		free(game, "shoal-sub");
		take(game, quiet);
		expect(offer(game, SUB).ok).toBe(true);
		free(game, SUB);
		free(game, "forge-top");
		expect(offer(game, "shoal-sub").ok).toBe(true);
	});

	it("takes back what free agents were still thinking about", () => {
		const game = askedAbout([], ROW);
		free(game, "shoal-sub");
		expect(offer(game, "shoal-sub").ok).toBe(true);
		const thinks = negotiationOf(market(game), "shoal-sub");
		expect(thinks?.status).toBe("interested");
		const { facts } = take(game, quiet);
		expect(facts).toContainEqual(
			expect.objectContaining({
				...{ type: "market.offerAnswered", answer: "withdrawn" },
				offerId: thinks?.offerId,
			}),
		);
		expect(negotiationOf(market(game), "shoal-sub")?.status).toBe("open");
	});

	/** What the answer that gives it says before it is chosen. */
	const said = (game: AskedGame) => {
		askNow(game, [{ ...quiet, id: "yes" }, { id: "nothing" }]);
		return openOf(game).options;
	};

	it("says its last day, the one it is settled after", () => {
		const game = askedAbout([], ROW);
		const [yes, nothing] = said(game);
		expect(nothing).not.toHaveProperty("closes");
		answer(game, "yes");
		expect(yes?.closes).toBe(progress(game)[0]?.day);
		expect(yes?.closes).toEqual(expect.any(Number));
	});

	it("says how many offers it takes back, and takes back those", () => {
		const game = askedAbout([], ROW);
		for (const player of ["forge-top", SUB, "shoal-sub", "breakwater-top"])
			free(game, player);
		const isWithdrawn = tells("market.offerAnswered");
		// One for the empty position, which the word lets go on.
		expect(offer(game, "breakwater-top").ok).toBe(true);
		expect(said(game)[0]).not.toHaveProperty("withdraws");
		const other = askedAbout([], ROW);
		free(other, "shoal-sub");
		expect(offer(other, "shoal-sub").ok).toBe(true);
		const [yes, nothing] = said(other);
		expect(yes?.withdraws).toBe(1);
		expect(nothing).not.toHaveProperty("withdraws");
		expect(isWithdrawn(answer(other, "yes"))).toBe(true);
		expect(isWithdrawn(answer(game, "yes"))).toBe(false);
	});

	it.each(["before", "after"] as const)(
		"covers an empty position once, with two offers made %s it",
		(when) => {
			const game = askedAbout([], ROW);
			for (const player of ["forge-top", SUB, "shoal-sub", "breakwater-sub"])
				free(game, player);
			const offerBoth = () => {
				for (const player of ["shoal-sub", "breakwater-sub"])
					expect(offer(game, player).ok).toBe(true);
			};
			if (when === "before") offerBoth();
			const { id } = take(game, quiet);
			if (when === "after") offerBoth();
			expect(settledIn(untilSettled(game))).toEqual([{ id, outcome: "kept" }]);
			const signed = game.told.filter(
				({ type, to }) => type === "market.transferred" && to === "forge",
			);
			expect(signed).toHaveLength(1);
		},
	);

	it("takes back the other offers as somebody fills the position", () => {
		const game = askedAbout([], ROW);
		for (const player of ["forge-top", SUB, "shoal-sub"]) free(game, player);
		take(game, quiet);
		expect(offer(game, "shoal-sub").ok).toBe(true);
		const { offerId } = negotiationOf(market(game), "shoal-sub") ?? {};
		const player = "breakwater-top";
		const fee = contractIn(market(game), player)?.buyout ?? 0;
		const facts = game.send("market.offer", {
			...{ player, fee, salary: 3_000_000, years: 2 },
		});
		expect(typesOf(facts)).toContain("market.transferred");
		expect(facts).toContainEqual(
			expect.objectContaining({ offerId, answer: "withdrawn", day: -1 }),
		);
	});

	it("binds the sporting director, whose signings fill the position too (#1621)", () => {
		const game = askedAbout([], ROW);
		game.send("staff.assign", {
			...{ team: "forge", person: "cy" },
			post: { role: "sportingDirector" },
		});
		for (const player of ["forge-top", SUB, "shoal-sub"]) free(game, player);
		take(game, quiet);
		const delegate = (player: string) =>
			game.attempt("market.delegate", { player });
		expect(delegate("shoal-mid")).toMatchObject({
			error: { code: "promised-no-signings" },
		});
		expect(offer(game, "shoal-sub").ok).toBe(true);
		const { offerId } = negotiationOf(market(game), "shoal-sub") ?? {};
		const facts = game.send("market.delegate", { player: "breakwater-top" });
		expect(typesOf(facts)).toContain("market.transferred");
		expect(facts).toContainEqual(
			expect.objectContaining({ offerId, answer: "withdrawn", day: -1 }),
		);
	});

	it("is kept when the window closes, not before", () => {
		const game = askedAbout([], ROW);
		const { id } = take(game, quiet);
		expect(progress(game)).toMatchObject([{ day: 4, progress: null }]);
		while (today(game) < 4) expect(settledIn(step(game))).toEqual([]);
		expect(settledIn(untilSettled(game))).toEqual([{ id, outcome: "kept" }]);
	});

	it("means the next window when none is open", () => {
		const game = askedCareer({ rows: ROW, sacking: false });
		stepUntil(game, () => today(game) > 4);
		take(game, quiet);
		expect(progress(game)).toMatchObject([{ day: 39 }]);
	});

	it("reaches the next offseason, of another season", () => {
		const game = askedAbout([], ROW);
		stepUntil(game, () => today(game) > 4);
		const { id } = take(game, quiet);
		stepUntil(game, tells("season.created"));
		expect(pending(game)).toHaveLength(1);
		expect(progress(game)).toMatchObject([{ day: 4 }]);
		expect(settledIn(untilSettled(game))).toEqual([{ id, outcome: "kept" }]);
		expect(careerOf(game).season.year).toBe(2027);
	});

	it("moves money of the season in which it is settled", () => {
		const game = askedAbout([], ROW);
		stepUntil(game, () => today(game) > 4);
		take(game, {
			later: {
				promise: { kind: "noSignings" },
				kept: [{ kind: "transfers", share: 200 }],
			},
		});
		expect(lines(untilSettled(game))).toMatchObject([
			{ season: 2027, sign: 1 },
		]);
	});
});

describe("a better starter before the window closes", () => {
	const better = word("signStarter");
	/** Promised, with Forge's top `less` points below Shoal's free substitute. */
	function against(less: number) {
		const game = askedAbout([], ROW);
		free(game, "shoal-sub");
		const { id } = take(game, better);
		const levels = new Map(
			everyone(careerOf(game).season).map((player) => [
				player.id,
				player.level,
			]),
		);
		const [promise] = pending(game);
		expect(promise?.bar).toMatchObject({
			top: levels.get("forge-top"),
			support: levels.get("forge-support"),
		});
		expect(reopen(game).career?.dilemmas.promises).toEqual(pending(game));
		const top = (levels.get("shoal-sub") ?? 0) - less;
		const bar = { ...promise?.bar, top };
		const { career } = careerOf(game);
		change(game, {
			dilemmas: {
				...career.dilemmas,
				promises: [{ ...promise, bar }] as never,
			},
		});
		return { game, id };
	}
	/** Offers him all it takes, and waits for his answer. */
	function signHim(game: AskedGame) {
		enrich(market(game), "forge");
		game.send("market.offer", {
			...{ player: "shoal-sub", fee: 0, salary: 3_000_000, years: 2 },
		});
		return stepUntil(game, tells("market.transferred"));
	}

	it("is kept the day he signs, the last one too", () => {
		const { game, id } = against(1);
		signHim(game);
		expect(settledIn(game.told)).toEqual([{ id, outcome: "kept" }]);
		expect(settledInAll(game, id)).toHaveLength(1);
	});

	it("does not count somebody of the same level", () => {
		const { game, id } = against(0);
		signHim(game);
		expect(settledIn(game.told)).toEqual([]);
		expect(settledIn(untilSettled(game))).toEqual([{ id, outcome: "broken" }]);
	});
});

describe("offering a renewal (P2, P3)", () => {
	const renew = word("offerRenewal");
	const promised = () => {
		const game = askedAbout([], ROW);
		enrich(market(game), "forge");
		return { game, ...take(game, renew, [SUB]) };
	};
	const fair = (game: AskedGame, id = SUB) => {
		const state = marketOf(market(game));
		const player = playerIn(state, id as never);
		if (!player) throw new Error("no player");
		return fairSalary(valueIn(state, player, "rift-league"), "rift-league");
	};
	const offer = (game: AskedGame, salary: number, player = SUB) =>
		game.send("market.offer", {
			player,
			fee: 0,
			salary,
			years: 3,
		});

	it("is kept with an offer of his value, though he says no", () => {
		const { game, id } = promised();
		const { market: now } = anyCareer(market(game));
		change(game, { market: { ...now, unsettled: [SUB as never] } });
		const facts = offer(game, fair(game));
		expect(typesOf(facts)).not.toContain("contract.renewed");
		expect(settledIn(facts)).toEqual([{ id, outcome: "kept" }]);
		expect(settledIn(offer(game, fair(game)))).toEqual([]);
	});

	it("is kept by a fair offer in a later window than a low one", () => {
		const TOP = "forge-top";
		const game = askedCareer({ rows: ROW, sacking: false });
		enrich(market(game), "forge");
		change(game, {
			contracts: careerOf(game).career.contracts.map((contract) =>
				"player" in contract && contract.player === TOP
					? { ...contract, untilSeason: 2027 }
					: contract,
			),
		});
		offer(game, fair(game, TOP) - 1, TOP);
		const { id } = take(game, renew, [TOP]);
		restUntil(game, 39);
		expect(settledIn(offer(game, fair(game, TOP), TOP))).toEqual([
			{ id, outcome: "kept" },
		]);
	});

	const spendRounds = (game: AskedGame) => {
		enrich(market(game), "forge");
		for (let round = 1; round <= 3; round++) offer(game, 100_000);
	};

	it("is not offered once the rounds of the window are spent", () => {
		const options = [
			{ ...renew, id: "word" },
			{ id: "save", effects: pay(200) },
			{ id: "spend", effects: pay(-200) },
		];
		const optionsAsked = (prepare: (game: AskedGame) => void) => {
			const row = askedBy("preseason", { options, neverRests: true });
			const game = askedAbout([SUB], [row]);
			prepare(game);
			stepUntil(game, tells("dilemma.opened"));
			return openOf(game).options.map(({ id }) => id);
		};
		expect(optionsAsked(() => {})).toContain("word");
		expect(optionsAsked(spendRounds)).toEqual(["save", "spend"]);
	});

	it("cannot be chosen if they were spent since it was asked", () => {
		const game = askedAbout([], ROW);
		const id = askNow(game, [{ ...renew, id: "yes" }, { id: "no" }], [SUB]);
		expect(openOf(game).options[0]?.blocked).toBeUndefined();
		spendRounds(game);
		expect(openOf(game).options[0]?.blocked).toBe("rounds");
		expect(game.attempt("dilemma.answer", { id, option: "yes" })).toMatchObject(
			{ ok: false, error: { code: "negotiation-over" } },
		);
	});

	it("does not count an offer below his value", () => {
		const { game } = promised();
		const facts = offer(game, fair(game) - 1);
		expect(typesOf(facts)).toContain("market.offerMade");
		expect(settledIn(facts)).toEqual([]);
		expect(progress(game)).toMatchObject([{ person: SUB, day: null }]);
		expect(reopen(game).career?.dilemmas.promises).toEqual(pending(game));
	});

	it("is broken when the season ends without one", () => {
		const { game, id } = promised();
		const facts = stepUntil(game, tells("season.created"));
		expect(settledIn(facts)).toEqual([{ id, outcome: "broken" }]);
		expect(lines(facts)).toMatchObject([{ season: 2027, sign: -1 }]);
	});

	const bid = (game: AskedGame, below: number) => {
		enrich(market(game), "shoal");
		const buyout = contractIn(market(game), SUB)?.buyout ?? 0;
		const made = offerBy(market(game), {
			...{ from: "shoal", player: SUB as never, fee: buyout - below },
			...{ salary: 3_000_000, years: 2 },
		});
		if (made.some(({ type }) => type === "market.transferred"))
			throw new Error("gone without the user");
		const { offerId } = negotiationOf(market(game), SUB, "shoal") ?? {};
		return game.send("market.answer", { offerId, answer: "sell" });
	};

	it("comes to nothing if his clause is paid", () => {
		const { game, id } = promised();
		const facts = bid(game, 0);
		expect(typesOf(facts)).toContain("market.transferred");
		expect(settledIn(facts)).toEqual([
			{ id, outcome: "void", reason: "personLeft" },
		]);
		expect(typesOf(facts)).not.toContain("finance.adjusted");
	});

	it.each([
		["sold", (game: AskedGame) => bid(game, 1)],
		[
			"released",
			(game: AskedGame) => game.send("contract.release", { player: SUB }),
		],
	] as const)("is broken if he is %s", (_, leave) => {
		const { game, id } = promised();
		expect(settledIn(leave(game))).toEqual([{ id, outcome: "broken" }]);
	});

	it("comes to nothing if he retires", () => {
		const { game, id } = promised();
		stepUntil(game, () => today(game) > 4);
		free(game, "shoal-sub");
		const { career, season } = careerOf(game);
		const { roster } = season.content;
		if (!roster?.players) throw new Error("no roster");
		const players = roster.players.filter((player) => player.id !== SUB);
		// As #1692 will leave whoever stops playing.
		const content = { ...season.content, roster: { ...roster, players } };
		change(game, {
			season: { ...career.season, season: { ...season, content } },
		});
		expect(settledIn(step(game))).toEqual([
			{ id, outcome: "void", reason: "personLeft" },
		]);
	});

	it("comes to nothing if the user is sacked by the same verdict", () => {
		const game = askedCareer({ level: 0, rows: ROW });
		// Nobody is sacked in their first year.
		stepUntil(game, tells("season.created"));
		const { id } = take(game, renew, ["forge-mid"]);
		const facts = stepUntil(game, tells("career.sacked"));
		expect(settledIn(facts)).toContainEqual({
			...{ id, outcome: "void", reason: "sacked" },
		});
		expect(typesOf(facts)).not.toContain("finance.adjusted");
	});
});
