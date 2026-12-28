import { DECISION_FACTORS, MAX_CONTRACT_YEARS } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { wageOf } from "../market/factors";
import { idiv } from "../math/int";
import { careerCore } from "./career.fixtures";
import {
	careerOf,
	change,
	limitsOf,
	type MarketGame,
	marketOf,
	sign,
	spend,
} from "./market.fixtures";
import { leagueOf } from "./market-people";
import {
	negotiationsOf,
	quoteOf,
	type StaffAsked,
	staffOpeningOf,
	staffOpinionsOf,
	staffOutlookOf,
	staffRow,
} from "./market-views.fixtures";
import {
	agree,
	asClub,
	closeWindows,
	type StaffGame,
	signStaff,
	staffContractIn,
	staffMarket,
} from "./staff-market.fixtures";
import { sackFrom } from "./staff-release";

// Plan 29, hiring, U2 to U4 and U6 (#1944): what someone of the staff minds of
// the user's club, what can be done with them and what the form opens on.

const HEAD = { role: "headCoach" } as const;
const ASSISTANT = { role: "assistantCoach" } as const;
const PSYCHOLOGIST = { role: "psychologist" } as const;
const analyst = (slot: number) => ({ role: "analyst", slot });
const refusal = (code: string, params = {}) => ({ code, params });
const NONE = {
	offer: null,
	clause: null,
	renew: null,
	sell: null,
	release: null,
};

function outlook(game: MarketGame, staff: string, post?: object) {
	const view = staffOutlookOf(game, { staff, ...(post && { post }) });
	if (!view) throw new Error(`no view of ${staff}`);
	return view;
}
const reasonOf = (
	game: MarketGame,
	asked: StaffAsked,
	factor: (typeof DECISION_FACTORS)[number],
) => {
	const found = outlook(game, asked.staff, asked.post).reasons.find(
		(reason) => reason.factor === factor,
	);
	if (!found) throw new Error(`no ${factor}`);
	return found;
};

describe("the six reasons", () => {
	it("weigh the same: the staff has no personality", () => {
		const { reasons } = outlook(staffMarket(), "flo", HEAD);
		expect(reasons.map(({ factor }) => factor)).toEqual([...DECISION_FACTORS]);
		expect(new Set(reasons.map(({ weight }) => weight))).toEqual(new Set([1]));
	});

	it("a better post counts for it and a worse one against", () => {
		const game = staffMarket();
		const post = (staff: string, own: object) =>
			reasonOf(game, { staff, post: own }, "minutes");
		expect(post("gus", HEAD)).toMatchObject({ effect: 2, estimated: false });
		expect(post("gus", ASSISTANT).effect).toBe(0);
		expect(post("flo", ASSISTANT).effect).toBe(-2);
	});

	it("without a post in the question, it is theirs", () => {
		const game = staffMarket();
		for (const staff of ["flo", "gus", "kit"])
			expect(reasonOf(game, { staff }, "minutes").effect).toBe(0);
	});

	it("a free person has no terms to compare, nor a club to leave", () => {
		const game = staffMarket();
		const { reasons, now } = outlook(game, "kit", PSYCHOLOGIST);
		expect(now).toBeNull();
		const effects = reasons.map(({ factor, effect }) => [factor, effect]);
		expect(Object.fromEntries(effects)).toMatchObject({
			money: 0,
			loyalty: 0,
			stability: 0,
		});
	});

	it("a contract that ends is seen with one more year", () => {
		const game = staffMarket();
		signStaff(game, "ana", { untilSeason: 2028 });
		expect(reasonOf(game, { staff: "ana" }, "stability").effect).toBe(0);
		signStaff(game, "ana", { untilSeason: 2026 });
		expect(outlook(game, "ana").prefers).toBe("long");
		expect(reasonOf(game, { staff: "ana" }, "stability").effect).toBe(2);
	});

	it("say what is only an estimate", () => {
		const game = staffMarket();
		signStaff(game, "flo", { untilSeason: 2027 });
		const guessed = outlook(game, "flo", HEAD)
			.reasons.filter(({ estimated }) => estimated)
			.map(({ factor }) => factor);
		expect(guessed).toContain("money");
		expect(guessed).not.toContain("ambition");
		expect(guessed).not.toContain("minutes");
	});
});

describe("both clubs", () => {
	it("are told without a rival, who is for the players", () => {
		const { here, now, importSlot } = outlook(staffMarket(), "flo", HEAD);
		expect(here).toMatchObject({ rival: null, seasons: 0 });
		expect(now).toMatchObject({ rival: null });
		expect(importSlot).toBeNull();
	});

	it("count the seasons since they joined", () => {
		const game = staffMarket();
		change(game, {
			tenures: new Map([["ana", { since: 2023, posts: [] }]]),
		});
		expect(outlook(game, "ana").here).toMatchObject({
			seasons: 3,
			countedSeasons: 3,
		});
		expect(reasonOf(game, { staff: "ana" }, "loyalty").effect).toBe(1);
	});
});

describe("what can be done", () => {
	it("with someone free: only an offer", () => {
		expect(outlook(staffMarket(), "kit", PSYCHOLOGIST).actions).toEqual({
			...NONE,
			offer: { refusal: null },
		});
	});

	it("with another club's: only their buyout", () => {
		const game = staffMarket();
		const { transfers } = limitsOf(game, "forge");
		signStaff(game, "flo", { buyout: transfers });
		expect(outlook(game, "flo", HEAD).actions).toEqual({
			...NONE,
			clause: { refusal: null },
		});
		signStaff(game, "flo", { buyout: transfers + 7 });
		expect(outlook(game, "flo", HEAD).actions.clause?.refusal).toEqual(
			refusal("over-budget", { by: 7 }),
		);
	});

	it("with one's own: renew and sack, and what that costs", () => {
		const game = staffMarket();
		signStaff(game, "ana", { salary: 90_000, untilSeason: 2027 });
		expect(outlook(game, "ana").actions).toEqual({
			...NONE,
			renew: { refusal: null },
			release: { refusal: null, cost: 90_000 },
		});
		signStaff(game, "ana", { untilSeason: 2025 });
		expect(outlook(game, "ana").actions.release).toEqual({
			refusal: null,
			cost: 0,
		});
	});

	it("with the window closed: anything but a buyout (F1, F5, E1)", () => {
		const game = staffMarket();
		closeWindows(game);
		expect(
			outlook(game, "kit", PSYCHOLOGIST).actions.offer?.refusal,
		).toBeNull();
		expect(outlook(game, "ana").actions).toMatchObject({
			renew: { refusal: null },
			release: { refusal: null },
		});
		expect(outlook(game, "flo", HEAD).actions.clause?.refusal).toEqual(
			refusal("window-closed"),
		);
	});
});

/** What each command answers, leaving the career as it was. */
function answersTo(game: StaffGame, { staff, post }: StaffAsked) {
	const before = game.session();
	const attempt = (kind: string, payload: object) => {
		const answer = game.attempt(kind, { staff, ...payload });
		game.restore(before);
		return answer.ok ? null : answer.error;
	};
	const offer = { salary: 0, years: MAX_CONTRACT_YEARS, ...(post && { post }) };
	return {
		offering: attempt("staff.offer", offer),
		release: attempt("staff.release", {}),
	};
}

describe("a refusal is the one of the command", () => {
	const at = (
		staff: string,
		post: object | undefined,
		prepare: (game: StaffGame) => unknown = () => null,
	) => ({ asked: { staff, ...(post && { post }) }, prepare });
	const playsToo = (game: StaffGame) =>
		sign(game, "shoal-sub", { untilSeason: 2027 });
	const refuseThrice = (staff: string, post?: object) => (game: StaffGame) => {
		for (let round = 1; round <= 3; round++)
			game.send("staff.offer", {
				staff,
				salary: 0,
				years: 3,
				...(post && { post }),
			});
	};
	const cases = {
		"someone free": at("kit", PSYCHOLOGIST),
		"a post past the next free one": at("kit", analyst(2)),
		"the wages already over the cap": at("kit", PSYCHOLOGIST, (game) =>
			spend(game, "forge", limitsOf(game, "forge").wages + 9),
		),
		"three rounds already": at(
			"kit",
			PSYCHOLOGIST,
			refuseThrice("kit", PSYCHOLOGIST),
		),
		"another club's": at("flo", HEAD, (game) =>
			signStaff(game, "flo", { buyout: 1_000 }),
		),
		"a clause beyond the budget": at("flo", HEAD, (game) =>
			signStaff(game, "flo", {
				buyout: limitsOf(game, "forge").transfers + 1,
			}),
		),
		"a clause with the window closed": at("flo", HEAD, closeWindows),
		"another club's without a contract": at("flo", HEAD, (game) =>
			signStaff(game, "flo", { untilSeason: 2025 }),
		),
		"someone who plays": at("shoal-sub", analyst(1), playsToo),
		"one's own": at("ana", undefined),
		"one's own for longer than an offer": at("ana", undefined, (game) =>
			signStaff(game, "ana", { untilSeason: 2029 }),
		),
		"a renewal after three rounds": at("ana", undefined, refuseThrice("ana")),
		"a wage beyond the budget to sack": at("ana", undefined, (game) =>
			signStaff(game, "ana", {
				salary: limitsOf(game, "forge").transfers + 3,
			}),
		),
	};

	const codes = new Set<string>();
	it.each(Object.entries(cases))("%s", (_, { asked, prepare }) => {
		const game = staffMarket();
		prepare(game);
		const { actions } = outlook(game, asked.staff, asked.post);
		const { offering, release } = answersTo(game, asked);
		const offered = actions.offer ?? actions.clause ?? actions.renew;
		expect(offered?.refusal).toEqual(offering);
		if (actions.release) expect(actions.release.refusal).toEqual(release);
		for (const answer of [offering, actions.release ? release : null])
			codes.add(answer?.code ?? "done");
	});

	it("and every reason is reached", () => {
		expect([...codes].sort()).toEqual([
			"done",
			"invalid-command",
			"negotiation-over",
			"over-budget",
			"over-wage-cap",
			"window-closed",
			"wrong-action",
		]);
	});

	it("nothing can be done while a day is half played", () => {
		const game = staffMarket();
		change(game, {
			season: { ...careerOf(game).season, dayLog: {} as never },
		});
		const halted = { refusal: refusal("wrong-action") };
		expect(answersTo(game, { staff: "ana" })).toEqual({
			offering: halted.refusal,
			release: halted.refusal,
		});
		expect(outlook(game, "ana").actions).toMatchObject({
			renew: halted,
			release: halted,
		});
		expect(staffOpeningOf(game, { staff: "ana" })).toBeNull();
	});
});

describe("what it must not tell (R5)", () => {
	/** The wage of the middle of their value on screen, in their own post. */
	function usual(game: MarketGame, staff: string) {
		const { min, max } = staffRow(game, staff)?.value ?? { min: 0, max: 0 };
		return wageOf(idiv(min + max, 2), leagueOf(marketOf(game), "shoal"));
	}

	it("the money comes from the range on screen, not from their value", () => {
		for (let seed = 1; seed <= 12; seed++) {
			const game = staffMarket({ seed });
			const fair = usual(game, "flo");
			const effectAt = (salary: number) => {
				signStaff(game, "flo", { salary, untilSeason: 2027 });
				return reasonOf(game, { staff: "flo", post: HEAD }, "money");
			};
			expect(effectAt(fair)).toMatchObject({ effect: 0, estimated: true });
			expect(effectAt(3 * fair).effect).toBe(3);
			expect(effectAt(1).effect).toBe(-3);
		}
	});

	it("what they usually earn is the wage of the range on screen", () => {
		const game = staffMarket();
		const league = leagueOf(marketOf(game), "shoal");
		const { min = 0, max = 0 } = staffRow(game, "flo")?.value ?? {};
		expect(
			staffOpeningOf(game, { staff: "flo", post: HEAD })?.usualSalary,
		).toEqual({ min: wageOf(min, league), max: wageOf(max, league) });
	});

	it("nothing moves with the hidden margin of each window", () => {
		const known = (seed: number) => {
			const { reasons, ...rest } = outlook(staffMarket({ seed }), "flo", HEAD);
			const { actions: _, ...clubs } = rest;
			return {
				...clubs,
				reasons: reasons.filter(({ factor }) => factor !== "money"),
			};
		};
		const first = known(1);
		for (const seed of [2, 3, 4, 5]) expect(known(seed)).toEqual(first);
	});

	it("changes nothing, however many times it is asked", () => {
		const game = staffMarket();
		const before = game.session();
		const saved = JSON.stringify(careerOf(game).market);
		for (const staff of ["ana", "flo", "kit"]) {
			expect(outlook(game, staff)).toEqual(outlook(game, staff));
			staffOpeningOf(game, { staff });
			staffOpinionsOf(game, staff);
		}
		expect(game.session()).toBe(before);
		expect(JSON.stringify(careerOf(game).market)).toBe(saved);
	});
});

describe("the form of an offer", () => {
	const opened = (game: MarketGame, asked: StaffAsked) => {
		const opening = staffOpeningOf(game, asked);
		if (!opening) throw new Error(`no offer for ${asked.staff}`);
		return opening;
	};

	it("of another club's starts on their salary, and the clause is the fee", () => {
		const game = staffMarket();
		signStaff(game, "flo", { salary: 70_000, buyout: 90_000 });
		expect(opened(game, { staff: "flo", post: HEAD })).toMatchObject({
			kind: "buyout",
			round: 1,
			post: HEAD,
			minYears: 1,
			terms: { fee: 90_000, salary: 70_000, years: 2 },
		});
	});

	it("of someone free starts on the least they usually earn there", () => {
		const { usualSalary, ...opening } = opened(staffMarket(), {
			staff: "kit",
			post: PSYCHOLOGIST,
		});
		expect(opening).toMatchObject({
			kind: "sign",
			terms: { fee: 0, salary: usualSalary.min },
		});
	});

	it("without a post in the question, it proposes theirs", () => {
		const game = staffMarket();
		expect(opened(game, { staff: "flo" }).post).toEqual(HEAD);
		expect(opened(game, { staff: "kit" }).post).toEqual(PSYCHOLOGIST);
		// Forge has an analyst: a second one replaces nobody.
		sign(game, "shoal-sub", { untilSeason: 2025 });
		expect(opened(game, { staff: "shoal-sub" }).post).toEqual(analyst(1));
	});

	it("a better post earns more", () => {
		const game = staffMarket();
		const as = (post: object) => opened(game, { staff: "gus", post });
		const [head, own] = [as(HEAD).usualSalary, as(ASSISTANT).usualSalary];
		expect(head.min).toBeGreaterThan(own.min);
		expect(head.max).toBeGreaterThan(own.max);
		// Nor is anyone cheaper in a lower post than in their own.
		expect(as(analyst(1)).usualSalary).toEqual(as(ASSISTANT).usualSalary);
	});

	it("a renewal is in the post held and lasts what it has to", () => {
		const game = staffMarket();
		signStaff(game, "ana", { untilSeason: 2026 });
		expect(opened(game, { staff: "ana" })).toMatchObject({
			kind: "renew",
			post: HEAD,
			minYears: 2,
			terms: { fee: 0, years: 2 },
		});
		signStaff(game, "ana", { untilSeason: 2028 });
		expect(opened(game, { staff: "ana" })).toMatchObject({ minYears: 3 });
		signStaff(game, "ana", { untilSeason: 2029 });
		expect(staffOpeningOf(game, { staff: "ana" })).toBeNull();
	});

	it("the next round starts on what they asked for, in the same post", () => {
		const game = staffMarket();
		game.send("staff.offer", {
			staff: "kit",
			post: ASSISTANT,
			salary: 1,
			years: 3,
		});
		const { asks } =
			careerOf(game).market.negotiations.find(
				(offer) => "staff" in offer && offer.staff === "kit",
			) ?? {};
		expect(asks).toMatchObject({ by: "staff" });
		expect(opened(game, { staff: "kit" })).toMatchObject({
			round: 2,
			post: ASSISTANT,
			terms: { salary: asks?.amount, years: 3 },
		});
	});

	it("the analyst's place offered is today's, once the others have moved", () => {
		const game = staffMarket();
		closeWindows(game);
		const offered = (staff: string) => ({
			view: negotiationsOf(game).find(
				(offer) => "staff" in offer && offer.staff === staff,
			),
			form: opened(game, { staff }).post,
		});
		const low = { salary: 1, years: 3 };
		agree(game, { staff: "kit", post: { role: "analyst", slot: 1 } });
		// Lou would replace Kit, and Max nobody.
		game.send("staff.offer", { staff: "lou", post: analyst(1), ...low });
		asClub(game, sackFrom, { team: "sunspoke", staff: "max" });
		game.send("staff.offer", { staff: "max", post: analyst(2), ...low });
		game.send("staff.release", { staff: "cy" });
		expect(offered("lou")).toMatchObject({
			view: { post: analyst(0) },
			form: analyst(0),
		});
		expect(offered("max")).toMatchObject({
			view: { post: analyst(1) },
			form: analyst(1),
		});
		game.send("staff.release", { staff: "kit" });
		expect(offered("max")).toMatchObject({
			view: { post: analyst(0) },
			form: analyst(0),
		});
	});

	it("is none after the last one, nor for whoever cannot be hired", () => {
		const game = staffMarket();
		signStaff(game, "flo", { untilSeason: 2025 });
		expect(staffOpeningOf(game, { staff: "flo" })).toBeNull();
		for (let round = 1; round <= 3; round++)
			game.send("staff.offer", {
				staff: "kit",
				post: PSYCHOLOGIST,
				salary: 0,
				years: 1,
			});
		expect(staffOpeningOf(game, { staff: "kit" })).toBeNull();
	});
});

describe("what they say of an offer", () => {
	it("ask for more, and signs or chooses if they get it", () => {
		for (const [close, met] of [
			[false, "chooses"],
			[true, "signs"],
		] as const) {
			const game = staffMarket();
			if (close) closeWindows(game);
			const offer = { staff: "kit", post: PSYCHOLOGIST, years: 2 };
			const facts = game.send("staff.offer", { ...offer, salary: 1 });
			const asked = facts.find(({ by }) => by === "staff");
			const view = staffOpinionsOf(game, "kit");
			expect(view).toMatchObject({
				received: [],
				request: null,
				own: { met, opinion: { answer: "counter", ask: asked?.ask } },
			});
			const next = game.send("staff.offer", { ...offer, salary: asked?.ask });
			expect(next.find(({ by }) => by === "staff")?.answer).toBe(
				close ? "accept" : "interested",
			);
		}
	});

	it("today's figure, not the one of days ago", () => {
		const game = staffMarket();
		const offer = { staff: "ana", salary: 1, years: 3 };
		signStaff(game, "ana", { salary: 60_000, untilSeason: 2026 });
		game.send("staff.offer", offer);
		const asked = () => staffOpinionsOf(game, "ana")?.own?.opinion?.ask ?? 0;
		const before = asked();
		signStaff(game, "ana", { salary: 160_000 });
		expect(asked()).toBeGreaterThan(before);
		expect(
			game
				.send("staff.offer", { ...offer, salary: asked() })
				.find(({ by }) => by === "staff")?.answer,
		).toBe("accept");
	});

	it("wait for the next market day once they like it", () => {
		const game = staffMarket();
		agree(game, { staff: "kit", post: PSYCHOLOGIST });
		expect(staffOpinionsOf(game, "kit")?.own).toMatchObject({
			met: null,
			opinion: { answer: "interested", ask: null },
		});
	});

	it("nothing before an offer or once it is signed", () => {
		const game = staffMarket();
		expect(staffOpinionsOf(game, "kit")).toEqual({
			received: [],
			own: null,
			request: null,
		});
		closeWindows(game);
		agree(game, { staff: "kit", post: PSYCHOLOGIST });
		expect(staffContractIn(game, "kit")).toBeDefined();
		expect(staffOpinionsOf(game, "kit")?.own).toBeNull();
	});
});

it("there is nothing without a career, a club of the user or the person", () => {
	const asked = { staff: "flo", post: HEAD };
	expect(staffOutlookOf(careerCore(), asked)).toBeNull();
	const game = staffMarket();
	expect(staffOutlookOf(game, { staff: "nobody" })).toBeNull();
	expect(staffOpeningOf(game, { staff: "nobody" })).toBeNull();
	expect(staffOpinionsOf(game, "nobody")).toBeNull();
	change(game, { sacked: { season: 2026, reason: "trust" as never } });
	expect(staffOutlookOf(game, asked)).toBeNull();
	expect(staffOpeningOf(game, asked)).toBeNull();
	expect(staffOpinionsOf(game, "flo")).toBeNull();
});

it("the quote says how they would see it, but its money is a guess", () => {
	const game = staffMarket();
	const offer = { staff: "gus", post: HEAD, salary: 100_000, years: 3 };
	const { reasons } = quoteOf(game, offer).offer ?? {};
	expect(reasons?.map(({ factor }) => factor)).toEqual([...DECISION_FACTORS]);
	expect(reasons?.find(({ factor }) => factor === "money")?.estimated).toBe(
		true,
	);
});
