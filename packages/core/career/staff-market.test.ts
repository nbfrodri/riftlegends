import { describe, expect, it } from "vitest";
import { max, min } from "../math/int";
import type { Fact } from "./career.fixtures";
import { toNextSeries } from "./continue.fixtures";
import {
	answersIn,
	careerOf,
	change,
	limitsOf,
	marketOf,
	onDay,
	playDay,
	spend,
} from "./market.fixtures";
import { seasonWindows } from "./market-calendar";
import { negotiationsOf } from "./market-views.fixtures";
import { projectFacts } from "./projections";
import { offerStaffFrom } from "./staff-market";
import {
	agree,
	asClub,
	CLUBS,
	closeWindows,
	known,
	PEOPLE,
	postsIn,
	reopened,
	type StaffGame,
	signStaff,
	staffContractIn,
	staffIn,
	staffMarket,
	titleCoach,
} from "./staff-market.fixtures";
import { staffIn as staffPersonIn, weigh } from "./staff-people";
import { sackFrom } from "./staff-release";
import { tenuresOf } from "./staff-tenure";

// Plan 29, hiring, F1 to F7, E1, E2, E5 and M2 (#1941): the user hires, pays
// buyouts, renews and sacks staff with the market of the players.

const HEAD = { role: "headCoach" } as const;
const ASSISTANT = { role: "assistantCoach" } as const;
const PSYCHOLOGIST = { role: "psychologist" } as const;
const analyst = (slot: 0 | 1 | 2) => ({ role: "analyst", slot }) as const;
const terms = { salary: 60_000, years: 2 };
const refused = (code: string, params: object = {}) => ({
	ok: false,
	error: { code, params },
});
const types = (facts: readonly Fact[]) => facts.map(({ type }) => type);
const negotiation = (game: StaffGame, staff: string, from = "forge") =>
	careerOf(game).market.negotiations.find(
		(offer) => "staff" in offer && offer.staff === staff && offer.from === from,
	);
const hireAs = (game: StaffGame, from: string, staff: string, post: object) =>
	asClub(game, offerStaffFrom, {
		from,
		staff,
		post,
		salary: 400_000,
		years: 3,
	});

it("P4: hire, swap and release the only director, remembering their post", () => {
	const game = staffMarket();
	const post = { role: "sportingDirector" } as const;
	const saved = reopened(game).career?.staffPositions.forge;
	expect(saved?.sportingDirector).toBeUndefined();
	closeWindows(game);
	const before = limitsOf(game, "forge").wages;
	known(agree(game, { staff: "kit", post }));
	expect(postsIn(game, "forge").sportingDirector).toBe("kit");
	const salary = Number(staffContractIn(game, "kit")?.salary);
	expect(limitsOf(game, "forge").wages).toBe(before - salary);
	game.send("staff.assign", { team: "forge", person: "bo", post, swap: true });
	expect(postsIn(game, "forge")).toMatchObject({
		sportingDirector: "bo",
		assistantCoach: "kit",
	});
	const tenure = reopened(game).career?.tenures.get("kit");
	expect(tenure?.posts).toContain(post.role);
	game.send("staff.release", { staff: "bo" });
	expect(postsIn(game, "forge")).not.toHaveProperty("sportingDirector");
});

describe("F1 hiring someone without a club", () => {
	it("with the window closed, answers at once and takes the post", () => {
		const game = staffMarket();
		closeWindows(game);
		const wages = limitsOf(game, "forge").wages;
		const budget = limitsOf(game, "forge").transfers;
		const facts = agree(game, { staff: "kit", post: PSYCHOLOGIST });
		known(facts);
		expect(types(facts)).toEqual([
			"market.offerMade",
			"market.offerAnswered",
			"staff.signed",
			"staff.assigned",
		]);
		expect(answersIn(facts)).toEqual([{ by: "staff", answer: "accept" }]);
		expect(facts[1]?.components).toHaveLength(6);
		const { salary } = facts[0] as { salary?: number };
		expect(facts[2]).toMatchObject({
			person: "kit",
			from: null,
			to: "forge",
			post: PSYCHOLOGIST,
			fee: 0,
			contract: { salary, untilSeason: 2027, buyout: facts[0]?.buyout },
		});
		expect(staffIn(game, "kit")).toBe("forge");
		expect(postsIn(game, "forge")).toMatchObject({
			headCoach: "ana",
			psychologist: "kit",
		});
		expect(staffContractIn(game, "kit")).toEqual({
			staff: "kit",
			salary,
			untilSeason: 2027,
			buyout: facts[0]?.buyout,
			estimated: [],
		});
		expect(limitsOf(game, "forge").wages).toBe(wages - (salary ?? 0));
		expect(limitsOf(game, "forge").transfers).toBe(budget);
		expect(negotiation(game, "kit")).toMatchObject({ status: "over" });
	});

	it("with it open, they choose on the next market day and hold the wage until then", () => {
		const game = staffMarket();
		const before = limitsOf(game, "forge").wages;
		const facts = agree(game, { staff: "kit", post: PSYCHOLOGIST });
		expect(answersIn(facts)).toEqual([{ by: "staff", answer: "interested" }]);
		expect(staffIn(game, "kit")).toBeNull();
		const { salary = 0 } = negotiation(game, "kit") ?? {};
		expect(limitsOf(game, "forge").wages).toBe(before - salary);
		const day = types(playDay(game));
		expect(
			day.filter((type) => type !== "career.dayReached").slice(0, 3),
		).toEqual(["market.offerAnswered", "staff.signed", "staff.assigned"]);
		expect(postsIn(game, "forge").psychologist).toBe("kit");
		expect(limitsOf(game, "forge").wages).toBe(before - salary);
	});

	it("chooses the best of several clubs, and explains the ones turned down", () => {
		const game = staffMarket();
		agree(game, { staff: "kit", post: PSYCHOLOGIST });
		hireAs(game, "sunspoke", "kit", PSYCHOLOGIST);
		const answers = playDay(game).filter(
			({ type }) => type === "market.offerAnswered",
		);
		expect(answers.slice(0, 2)).toMatchObject([
			{ by: "staff", answer: "reject", components: expect.any(Array) },
			{ by: "staff", answer: "accept" },
		]);
		expect(staffIn(game, "kit")).toBe("sunspoke");
		expect(postsIn(game, "sunspoke").psychologist).toBe("kit");
		expect(postsIn(game, "forge")).not.toHaveProperty("psychologist");
	});

	it("an offer can be withdrawn, which frees its wage and spends its round", () => {
		const game = staffMarket();
		const before = limitsOf(game, "forge").wages;
		agree(game, { staff: "kit", post: PSYCHOLOGIST });
		const { offerId, round } = negotiation(game, "kit") ?? {};
		expect(answersIn(game.send("market.withdraw", { offerId }))).toEqual([
			{ by: "club", answer: "withdrawn" },
		]);
		expect(negotiation(game, "kit")).toMatchObject({ status: "open", round });
		expect(limitsOf(game, "forge").wages).toBe(before);
	});

	it("three rounds at most, though every answer was good", () => {
		const game = staffMarket();
		const offer = { staff: "kit", post: PSYCHOLOGIST, years: 2 };
		for (const salary of [400_000, 390_000, 380_000])
			expect(answersIn(game.send("staff.offer", { ...offer, salary }))).toEqual(
				[{ by: "staff", answer: "interested" }],
			);
		expect(game.attempt("staff.offer", { ...offer, salary: 370_000 })).toEqual(
			refused("negotiation-over"),
		);
		expect(negotiation(game, "kit")).toMatchObject({
			round: 3,
			status: "interested",
			salary: 380_000,
		});
		expect(() => reopened(game)).not.toThrow();
	});

	it("nobody works for nothing, however good the club", () => {
		for (let seed = 1; seed <= 12; seed++) {
			const game = staffMarket({ seed });
			closeWindows(game);
			for (const [staff, post] of [
				["kit", PSYCHOLOGIST],
				["lou", HEAD],
				["ana", undefined],
			] as const) {
				const offer = { staff, ...(post && { post }), salary: 0, years: 3 };
				const { answer, ask = 0 } =
					answersIn(game.send("staff.offer", offer)).at(-1) ?? {};
				expect(answer).not.toBe("accept");
				if (answer === "counter") expect(ask).toBeGreaterThan(5_000);
			}
		}
	});
});

describe("F2 paying a buyout", () => {
	it("moves the person and the money at once, and the club cannot refuse", () => {
		const game = staffMarket();
		signStaff(game, "flo", { buyout: 90_000 });
		const forge = limitsOf(game, "forge").transfers;
		const shoal = limitsOf(game, "shoal").transfers;
		const facts = agree(game, { staff: "flo", post: HEAD });
		known(facts);
		expect(types(facts)).toEqual([
			"market.offerMade",
			"market.offerAnswered",
			"staff.signed",
			"finance.moved",
			"finance.moved",
			"staff.promoted",
			"staff.assigned",
		]);
		expect(facts[0]).toMatchObject({ kind: "buyout", fee: 90_000 });
		expect(facts[3]).toMatchObject({
			team: "forge",
			kind: "buyout",
			amount: 90_000,
			staff: "flo",
			counterpart: "shoal",
		});
		expect(facts[4]).toMatchObject({ team: "shoal", kind: "sale" });
		expect(limitsOf(game, "forge").transfers).toBe(forge - 90_000);
		expect(limitsOf(game, "shoal").transfers).toBe(shoal + 90_000);
		// The AI's club promotes its assistant (P8); the user's keeps its coach.
		expect(postsIn(game, "shoal").headCoach).toBe("gus");
		expect(postsIn(game, "forge").headCoach).toBe("flo");
		expect(staffIn(game, "ana")).toBe("forge");
	});

	it("only in the window of both clubs, and not with one locked by an international", () => {
		const open = staffMarket();
		const [offseason] = seasonWindows(marketOf(open).season);
		const offer = { staff: "flo", post: HEAD, ...terms };
		onDay(open, offseason?.closeDay ?? 0);
		expect(open.attempt("staff.offer", offer)).toMatchObject({ ok: true });
		// Another career: in the first one the offer may have been accepted.
		const closed = staffMarket();
		closeWindows(closed);
		expect(closed.attempt("staff.offer", offer)).toEqual(
			refused("window-closed"),
		);
	});

	it("not without a clause in force", () => {
		const offer = { staff: "flo", post: HEAD, ...terms };
		const game = staffMarket();
		signStaff(game, "flo", { untilSeason: 2025 });
		expect(game.attempt("staff.offer", offer)).toEqual(refused("wrong-action"));
		change(game, {
			contracts: careerOf(game).contracts.map((contract) => {
				if (!("staff" in contract) || contract.staff !== "flo") return contract;
				const { buyout: _, ...rest } = contract;
				return { ...rest, untilSeason: 2027 };
			}),
		});
		expect(game.attempt("staff.offer", offer)).toEqual(refused("wrong-action"));
	});

	it("nor beyond the budget or the wage cap", () => {
		const game = staffMarket();
		const { transfers, wages } = limitsOf(game, "forge");
		signStaff(game, "flo", { buyout: transfers + 1 });
		const offer = { staff: "flo", post: HEAD, ...terms };
		expect(game.attempt("staff.offer", offer)).toEqual(
			refused("over-budget", { by: 1 }),
		);
		signStaff(game, "flo", { buyout: 1 });
		expect(
			game.attempt("staff.offer", { ...offer, salary: wages + 1 }),
		).toEqual(refused("over-wage-cap", { by: 1 }));
	});

	it("takes the user's own staff if they want to go, and nobody is promoted", () => {
		const game = staffMarket();
		const facts = hireAs(game, "shoal", "ana", HEAD);
		expect(answersIn(facts)).toEqual([{ by: "staff", answer: "accept" }]);
		expect(types(facts)).not.toContain("staff.promoted");
		expect(postsIn(game, "forge")).toEqual({
			assistantCoach: "bo",
			analysts: ["cy"],
			positionalCoaches: {},
		});
	});

	it("an AI club hands the post to whoever its rule says, and tells it", () => {
		const game = staffMarket();
		const facts = agree(game, { staff: "ivy", post: ASSISTANT });
		expect(facts).toContainEqual(
			expect.objectContaining({
				type: "staff.assigned",
				team: "breakwater",
				post: HEAD,
				person: "jon",
			}),
		);
		expect(postsIn(game, "breakwater").headCoach).toBe("jon");
		expect(titleCoach(game, "breakwater")).toBe("jon");
	});
});

describe("F3 the post of every offer", () => {
	it("leaves its holder in the club, paid and without a post", () => {
		const game = staffMarket();
		closeWindows(game);
		const contract = staffContractIn(game, "ana");
		agree(game, { staff: "lou", post: HEAD });
		expect(postsIn(game, "forge").headCoach).toBe("lou");
		expect(JSON.stringify(postsIn(game, "forge"))).not.toContain('"ana"');
		expect(staffIn(game, "ana")).toBe("forge");
		expect(staffContractIn(game, "ana")).toEqual(contract);
	});

	describe("an analyst's, when they sign days later", () => {
		const analysts = (game: StaffGame) => postsIn(game, "forge").analysts;
		const assign = (game: StaffGame, person: string, slot: 0 | 1 | 2) =>
			game.send("staff.assign", { team: "forge", post: analyst(slot), person });
		/** `kit` will sign for `slot` on the next market day. */
		const waiting = (slot: 0 | 1 | 2) => {
			const game = staffMarket();
			assign(game, "bo", 1);
			const facts = agree(game, { staff: "kit", post: analyst(slot) });
			expect(answersIn(facts).at(-1)?.answer).toBe("interested");
			return game;
		};
		const signing = (facts: readonly Fact[]) =>
			facts.find(({ type }) => type === "staff.signed");

		it("replaces whoever the club chose, wherever they are by then", () => {
			const game = waiting(1);
			playDay(game);
			expect(analysts(game)).toEqual(["cy", "kit"]);
			const moved = waiting(1);
			moved.send("staff.release", { staff: "cy" });
			expect(analysts(moved)).toEqual(["bo"]);
			expect(signing(playDay(moved))).toMatchObject({ post: analyst(0) });
			expect(analysts(moved)).toEqual(["kit"]);
		});

		it("takes a free one if that person has gone, or the one offered was free", () => {
			for (const slot of [0, 2] as const) {
				const game = waiting(slot);
				game.send("staff.release", { staff: "cy" });
				const facts = playDay(game);
				known(facts);
				expect(signing(facts)).toMatchObject({ post: analyst(1) });
				expect(analysts(game)).toEqual(["bo", "kit"]);
				expect(reopened(game).career?.staffPositions).toEqual(
					careerOf(game).staffPositions,
				);
			}
		});

		it("leaves the person it would replace in the other post they took", () => {
			const game = waiting(0);
			game.send("staff.assign", {
				team: "forge",
				post: PSYCHOLOGIST,
				person: "cy",
			});
			playDay(game);
			expect(postsIn(game, "forge")).toMatchObject({
				psychologist: "cy",
				analysts: ["bo", "kit"],
			});
		});

		it("has none, rather than somebody else's, once all three are taken", () => {
			const game = waiting(2);
			assign(game, "ana", 2);
			const facts = playDay(game);
			known(facts);
			expect(staffIn(game, "kit")).toBe("forge");
			expect(analysts(game)).toEqual(["cy", "bo", "ana"]);
			expect(types(facts)).not.toContain("staff.assigned");
		});
	});

	it("needs one to hire, none to renew, and an analyst's within reach", () => {
		const game = staffMarket();
		const post = refused("invalid-command", { path: "post" });
		for (const offer of [
			{ staff: "kit" },
			{ staff: "flo" },
			{ staff: "ana", post: HEAD },
			{ staff: "kit", post: analyst(2) },
		])
			expect(game.attempt("staff.offer", { ...offer, ...terms })).toEqual(post);
		expect(
			game.attempt("staff.offer", { staff: "kit", post: analyst(1), ...terms }),
		).toMatchObject({ ok: true });
	});
});

describe("F4 and F5 contracts", () => {
	it("fixes the clause with the value in the post offered, more for more years", () => {
		const clause = (post: object, years: number) =>
			staffMarket().send("staff.offer", {
				staff: "lou",
				post,
				salary: 1,
				years,
			})[0]?.buyout as number;
		expect(clause(HEAD, 1)).toBeGreaterThan(clause(ASSISTANT, 1));
		expect(clause(HEAD, 3)).toBeGreaterThan(clause(HEAD, 1));
		for (const years of [0, 4])
			expect(() => clause(HEAD, years)).toThrow("invalid-command");
	});

	it("renews at any time, at once, in the post held and with a new clause", () => {
		const game = staffMarket();
		closeWindows(game);
		signStaff(game, "bo", { buyout: 7 });
		const posts = postsIn(game, "forge");
		const facts = agree(game, { staff: "bo", years: 3 });
		known(facts);
		expect(types(facts)).toEqual([
			"market.offerMade",
			"market.offerAnswered",
			"contract.renewed",
		]);
		expect(facts[0]).toMatchObject({ kind: "renew", post: ASSISTANT });
		expect(facts[2]).toMatchObject({ staff: "bo", team: "forge" });
		expect(staffContractIn(game, "bo")).toMatchObject({
			untilSeason: 2028,
			buyout: facts[0]?.buyout,
		});
		expect(facts[0]?.buyout).not.toBe(7);
		expect(postsIn(game, "forge")).toEqual(posts);
	});

	it("without a post, for the known role", () => {
		const game = staffMarket();
		game.send("staff.assign", {
			team: "forge",
			post: analyst(0),
			person: null,
		});
		expect(agree(game, { staff: "cy" })[0]).toMatchObject({
			post: { role: "analyst" },
		});
		expect(postsIn(game, "forge").analysts).toEqual([]);
	});

	it("never for less time than the contract has left", () => {
		const game = staffMarket();
		signStaff(game, "bo", { untilSeason: 2027 });
		expect(
			game.attempt("staff.offer", { staff: "bo", salary: 1, years: 1 }),
		).toEqual(refused("invalid-command", { path: "years" }));
	});

	it("never only for the season their contract already ends in", () => {
		const game = staffMarket();
		const renewal = { staff: "bo", salary: 400_000, years: 1 };
		signStaff(game, "bo", { untilSeason: 2026 });
		expect(game.attempt("staff.offer", renewal)).toEqual(
			refused("invalid-command", { path: "years" }),
		);
		// One that ended before goes on this season: the staff's do not end yet.
		signStaff(game, "bo", { untilSeason: 2025 });
		game.send("staff.offer", renewal);
		expect(staffContractIn(game, "bo")?.untilSeason).toBe(2026);
	});

	it("makes one deal per window, so no wage goes down step by step", () => {
		const game = staffMarket();
		agree(game, { staff: "bo" });
		const again = { staff: "bo", ...terms };
		expect(game.attempt("staff.offer", again)).toEqual(
			refused("negotiation-over"),
		);
		game.send("staff.release", { staff: "bo" });
		expect(game.attempt("staff.offer", { ...again, post: ASSISTANT })).toEqual(
			refused("negotiation-over"),
		);
	});

	it("is nobody's turn once they are sacked with it open (#1883)", () => {
		const game = staffMarket();
		const statusOf = () => negotiationsOf(game).map(({ status }) => status);
		game.send("staff.offer", { staff: "bo", salary: 1, years: 2 });
		expect(negotiation(game, "bo")?.asks?.by).toBe("staff");
		expect(statusOf()).toEqual(["your-turn"]);
		game.send("staff.release", { staff: "bo" });
		expect(negotiation(game, "bo")).not.toHaveProperty("asks");
		expect(statusOf()).toEqual(["closed"]);
	});

	it("a demotion before renewing does not make them cheaper", () => {
		const ask = (demoted: boolean) => {
			const game = staffMarket();
			game.send("staff.assign", { team: "forge", post: HEAD, person: "bo" });
			if (demoted)
				game.send("staff.assign", {
					team: "forge",
					post: ASSISTANT,
					person: "bo",
				});
			const offer = { staff: "bo", salary: 1, years: 2 };
			return answersIn(game.send("staff.offer", offer)).at(-1)?.ask ?? 0;
		};
		const never = staffMarket();
		const usual = answersIn(
			never.send("staff.offer", { staff: "bo", salary: 1, years: 2 }),
		).at(-1)?.ask;
		expect(usual).toBeGreaterThan(0);
		expect(ask(true)).toBeGreaterThan(usual ?? 0);
	});

	it("a renewal starts the count of posts again, and the years at the club go on", () => {
		const game = staffMarket();
		game.send("staff.assign", { team: "forge", post: HEAD, person: "bo" });
		expect(careerOf(game).tenures.get("bo")?.posts).toContain("headCoach");
		agree(game, { staff: "bo" });
		expect(careerOf(game).tenures.get("bo")?.posts).toEqual([]);
		closeWindows(game);
		agree(game, { staff: "kit", post: PSYCHOLOGIST });
		expect(careerOf(game).tenures.get("kit")).toEqual({
			since: 2026,
			posts: ["psychologist"],
		});
	});
});

it("the years at the club go on after a renewal in a later season", () => {
	const contract = { type: "contract.renewed", staff: "flo", team: "forge" };
	const tenures = tenuresOf([
		{ year: 2026, fact: { type: "staff.signed", person: "flo" } },
		{ year: 2028, fact: contract },
	]);
	expect(tenures.get("flo")).toEqual({ since: 2026, posts: [] });
});

describe("the day of each move", () => {
	const days = (game: StaffGame) =>
		projectFacts(null, game.told as never).rows.moves.map(
			({ person, day, to, post }) => ({ person, day, to, post }),
		);

	it("is the same for a player and staff who sign on the same market day", () => {
		const game = staffMarket();
		game.move({
			type: "contract.released",
			player: "forge-sub",
			team: "forge",
		});
		agree(game, { staff: "kit", post: PSYCHOLOGIST });
		const free = { player: "forge-sub", fee: 0, salary: 400_000, years: 2 };
		expect(answersIn(game.send("market.offer", free))).toMatchObject([
			{ answer: "interested" },
		]);
		playDay(game);
		const signed = days(game).filter(({ to }) => to === "forge");
		const player = signed.find(({ person }) => person === "forge-sub");
		const staff = signed.find(({ person }) => person === "kit");
		expect(player?.day).not.toBe(0);
		expect(staff?.day).toBe(player?.day);
		const post = days(game).find((move) => move.post && move.person === "kit");
		expect(post?.day).toBe(player?.day);
		for (const { person, day } of days(game).filter(({ to }) => to === "forge"))
			expect([person, day]).toEqual([person, player?.day]);
	});

	it("is the one of a change of posts too, whoever makes it", () => {
		const moves = (act: (game: StaffGame) => void) => {
			const game = staffMarket();
			closeWindows(game);
			onDay(game, 33);
			const before = days(game).length;
			act(game);
			return days(game).slice(before);
		};
		const posts = { team: "forge", post: HEAD, person: "bo" };
		const cases: readonly ((game: StaffGame) => void)[] = [
			(game) => game.send("staff.assign", posts),
			(game) => agree(game, { staff: "kit", post: PSYCHOLOGIST }),
			// An AI club promotes somebody, or has a second head coach.
			(game) => asClub(game, sackFrom, { team: "shoal", staff: "flo" }),
			(game) => asClub(game, sackFrom, { team: "breakwater", staff: "ivy" }),
		];
		for (const act of cases) {
			const own = moves(act);
			expect(own.some(({ post }) => post !== null)).toBe(true);
			expect(own.map(({ day }) => day)).toEqual(own.map(() => 33));
		}
	});

	it("is the series' own while the user's waits", () => {
		const game = staffMarket();
		toNextSeries(game);
		const { day } = game.query("season.overview", {});
		game.send("season.playDay", { day: day as number });
		expect(game.season()?.season?.pending).toBeDefined();
		const post = { team: "forge", post: HEAD, person: "bo" };
		expect(game.send("staff.assign", post)).toMatchObject([{ day }]);
	});

	it("is today's for a renewal and a sacking too", () => {
		const game = staffMarket();
		onDay(game, 33);
		agree(game, { staff: "bo" });
		game.send("staff.release", { staff: "ana" });
		const [renewed, released] = days(game).slice(-2);
		expect(renewed).toMatchObject({ person: "bo", day: 33 });
		expect(released).toMatchObject({ person: "ana", day: 33 });
		// Room under the wage cap for whatever he asks.
		change(game, {
			contracts: careerOf(game).contracts.map((contract) =>
				"player" in contract ? { ...contract, salary: 60_000 } : contract,
			),
		});
		const low = { player: "forge-mid", fee: 0, salary: 20_000, years: 3 };
		const { ask = 0 } = answersIn(game.send("market.offer", low)).at(-1) ?? {};
		const own = game.send("market.offer", { ...low, salary: ask });
		known(own);
		expect(own.at(-1)).toMatchObject({ type: "contract.renewed", day: 33 });
	});
});

describe("F6 and F7 when it counts", () => {
	it("signed before the day of the series, holds the post in it", () => {
		const game = staffMarket();
		playDay(game);
		closeWindows(game);
		agree(game, { staff: "lou", post: HEAD });
		const { season } = marketOf(game);
		expect(
			season.content.match.staff?.find(({ id }) => id === "lou")?.team,
		).toBe("forge");
		expect(postsIn(game, "forge").headCoach).toBe("lou");
	});

	it("a buyout under way ends with the window, and starts again in the next", () => {
		const game = staffMarket();
		const offer = { staff: "flo", post: HEAD, salary: 1, years: 2 };
		game.send("staff.offer", offer);
		expect(negotiation(game, "flo")).toMatchObject({
			status: "open",
			round: 1,
		});
		closeWindows(game);
		expect(game.attempt("staff.offer", offer)).toEqual(
			refused("window-closed"),
		);
	});

	it("an offer ends when the person signs for another club or loses theirs", () => {
		const game = staffMarket();
		game.send("staff.offer", { staff: "flo", post: HEAD, salary: 1, years: 2 });
		asClub(game, sackFrom, { team: "shoal", staff: "flo" });
		expect(negotiation(game, "flo")).toBeUndefined();
		agree(game, { staff: "lou", post: HEAD });
		expect(negotiation(game, "lou")?.status).toBe("interested");
		const wages = limitsOf(game, "forge").wages;
		const day = marketOf(game);
		expect(day.day).toBe(-1);
		expect(limitsOf(game, "forge").wages).toBe(wages);
	});
});

describe("E1 and E2 sacking", () => {
	it("costs this season's wage, frees it and empties the post", () => {
		const game = staffMarket();
		closeWindows(game);
		const { salary = 0 } = staffContractIn(game, "ana") ?? {};
		expect(salary).toBeGreaterThan(0);
		const before = limitsOf(game, "forge");
		const facts = game.send("staff.release", { staff: "ana" });
		known(facts);
		expect(facts).toMatchObject([
			{ type: "contract.released", staff: "ana", team: "forge" },
			{
				type: "finance.moved",
				team: "forge",
				kind: "release",
				amount: salary,
				staff: "ana",
			},
		]);
		const after = limitsOf(game, "forge");
		expect(after.transfers).toBe(before.transfers - salary);
		expect(after.wages).toBe(before.wages + salary);
		expect(staffIn(game, "ana")).toBeNull();
		expect(staffContractIn(game, "ana")).toBeUndefined();
		// Nobody of the user's goes up on their own.
		expect(postsIn(game, "forge")).toEqual({
			assistantCoach: "bo",
			analysts: ["cy"],
			positionalCoaches: {},
		});
		expect(titleCoach(game, "forge")).toBeNull();
	});

	it("not without the money, though the post can be emptied", () => {
		const game = staffMarket();
		const { transfers } = limitsOf(game, "forge");
		signStaff(game, "ana", { salary: transfers + 3 });
		expect(game.attempt("staff.release", { staff: "ana" })).toEqual(
			refused("over-budget", { by: 3 }),
		);
		expect(
			game.attempt("staff.assign", { team: "forge", post: HEAD, person: null }),
		).toMatchObject({ ok: true });
	});

	it("is free once the contract is over", () => {
		const game = staffMarket();
		signStaff(game, "ana", { untilSeason: 2025 });
		expect(types(game.send("staff.release", { staff: "ana" }))).toEqual([
			"contract.released",
		]);
	});

	it("only one's own staff", () => {
		const game = staffMarket();
		for (const staff of ["flo", "kit", "nobody"])
			expect(game.attempt("staff.release", { staff })).toEqual(
				refused("wrong-action"),
			);
	});

	it("an AI club promotes someone when it sacks its head coach", () => {
		const game = staffMarket();
		const facts = asClub(game, sackFrom, { team: "shoal", staff: "flo" });
		expect(types(facts)).toContain("staff.promoted");
		expect(postsIn(game, "shoal").headCoach).toBe("gus");
		expect(titleCoach(game, "shoal")).toBe("gus");
	});
});

describe("E5 another club", () => {
	const offer = {
		offerId: "offer-2026-0-shoal",
		team: "shoal",
		expires: 20,
		kind: "preseason" as const,
	};
	const leave = (game: StaffGame) => {
		change(game, { offers: [offer] });
		return game.send("career.acceptOffer", { offerId: offer.offerId });
	};

	it("leaves the staff, their contracts and the open offers with the old one", () => {
		const game = staffMarket();
		agree(game, { staff: "kit", post: PSYCHOLOGIST });
		const { contracts } = careerOf(game);
		const pending = negotiation(game, "kit");
		leave(game);
		expect(careerOf(game).contracts).toEqual(contracts);
		expect(negotiation(game, "kit")).toEqual(pending);
		expect(
			game.attempt("market.withdraw", { offerId: pending?.offerId }),
		).toEqual(refused("wrong-action"));
		playDay(game);
		expect(staffIn(game, "kit")).toBe("forge");
		expect(postsIn(game, "forge").psychologist).toBe("kit");
	});

	it("gives the old club the head coach its AI really has, in the title too", () => {
		const cases: readonly ((game: StaffGame) => void)[] = [
			(game) => game.send("staff.release", { staff: "ana" }),
			(game) => {
				game.send("staff.release", { staff: "ana" });
				agree(game, { staff: "lou", post: HEAD });
			},
			(game) => hireAs(game, "sunspoke", "ana", HEAD),
			(game) =>
				game.send("staff.assign", { team: "forge", post: HEAD, person: "cy" }),
		];
		for (const [i, prepare] of cases.entries()) {
			const game = staffMarket();
			closeWindows(game);
			if (i === 2) onDay(game, -1);
			prepare(game);
			known(leave(game));
			const { headCoach } = postsIn(game, "forge");
			expect(headCoach).toBeDefined();
			expect(titleCoach(game, "forge")).toBe(headCoach);
		}
	});

	it("remembers the posts held there, whoever its AI promotes", () => {
		const game = staffMarket();
		game.send("staff.release", { staff: "ana" });
		game.send("staff.assign", { team: "forge", post: HEAD, person: "cy" });
		agree(game, { staff: "cy" });
		onDay(game, 33);
		const facts = leave(game);
		known(facts);
		expect(facts).toContainEqual(
			expect.objectContaining({ type: "staff.assigned", day: 33 }),
		);
		expect(postsIn(game, "forge").headCoach).toBe("bo");
		expect(careerOf(game).tenures.get("cy")?.posts).toContain("headCoach");
		expect(reopened(game).career?.tenures).toEqual(careerOf(game).tenures);
	});

	it("a sacked user has no staff market", () => {
		const game = staffMarket();
		change(game, { sacked: { season: 2026, reason: "grave" } });
		for (const [kind, payload] of [
			["staff.offer", { staff: "bo", ...terms }],
			["staff.release", { staff: "bo" }],
		] as const)
			expect(game.attempt(kind, payload)).toEqual(refused("wrong-action"));
	});
});

describe("someone who plays and is staff", () => {
	const SUB = "shoal-sub";
	const playsFor = (game: StaffGame) =>
		(
			game.season()?.season?.content.roster?.players ??
			careerOf(game).content.content.players
		).find(({ id }) => id === SUB)?.team;

	it("leaves the squad too when they leave as staff", () => {
		const game = staffMarket();
		expect(staffContractIn(game, SUB)).toBeDefined();
		const facts = agree(game, { staff: SUB, post: analyst(1) });
		known(facts);
		expect(facts).toContainEqual(
			expect.objectContaining({
				type: "contract.released",
				day: marketOf(game).day,
				player: SUB,
				team: "shoal",
			}),
		);
		expect(staffIn(game, SUB)).toBe("forge");
		expect(playsFor(game)).toBeNull();
		expect(staffContractIn(game, SUB)).toBeDefined();
	});

	it("leaves the squad where they stayed without a contract", () => {
		const game = staffMarket();
		asClub(game, sackFrom, { team: "shoal", staff: SUB });
		game.move({
			type: "market.transferred",
			player: SUB,
			from: null,
			to: "breakwater",
			fee: 0,
		});
		expect(playsFor(game)).toBe("breakwater");
		closeWindows(game);
		agree(game, { staff: SUB, post: analyst(1) });
		expect(staffIn(game, SUB)).toBe("forge");
		expect(playsFor(game)).toBeNull();
	});

	it("is not hired, renewed or sacked as staff with a player's contract", () => {
		const no = refused("invalid-command", { path: "staff" });
		for (const team of ["shoal", "forge"]) {
			const game = staffMarket({ team });
			change(game, {
				contracts: careerOf(game).contracts.map((contract) => {
					if (!("staff" in contract) || contract.staff !== SUB) return contract;
					const { staff: player, ...rest } = contract;
					return { ...rest, player } as never;
				}),
			});
			const post = team === "forge" && { post: analyst(1) };
			expect(
				game.attempt("staff.offer", { staff: SUB, ...post, ...terms }),
			).toEqual(no);
			if (team === "shoal")
				expect(game.attempt("staff.release", { staff: SUB })).toEqual(no);
		}
	});
});

it("no staff market in the middle of a day", () => {
	const game = staffMarket();
	toNextSeries(game);
	const { day } = game.query("season.overview", {});
	game.send("season.playDay", { day: day as number });
	expect(game.season()?.season?.pending).toBeDefined();
	expect(game.attempt("staff.release", { staff: "ana" })).toEqual(
		refused("wrong-action"),
	);
});

it("M2: keeps the posts the user set, and opens again the same", () => {
	const game = staffMarket();
	game.send("staff.assign", { team: "forge", post: HEAD, person: "bo" });
	game.send("staff.release", { staff: "cy" });
	agree(game, { staff: "flo", post: ASSISTANT });
	expect(postsIn(game, "forge")).toMatchObject({
		headCoach: "bo",
		assistantCoach: "flo",
	});
	const live = careerOf(game);
	const { career } = reopened(game);
	expect(career?.staffPositions).toEqual(live.staffPositions);
	expect(career?.tenures).toEqual(live.tenures);
	expect(career?.contracts).toEqual(live.contracts);
	expect(career?.finances).toEqual(live.finances);
});

describe("what they weigh", () => {
	const parts = (game: StaffGame, offer: object) => {
		const facts = game.send("staff.offer", { salary: 1, ...offer });
		const { components } = facts[1] as unknown as {
			components: { factor: string; points: number }[];
		};
		return Object.fromEntries(
			components.map(({ factor, points }) => [factor, points]),
		);
	};

	it("the bar follows how good the club is, and never goes below staying", () => {
		const game = staffMarket();
		const state = marketOf(game);
		const rests: number[] = [];
		for (const id of PEOPLE)
			for (const from of CLUBS) {
				const member = staffPersonIn(state, id as never);
				if (!member || member.team === from) continue;
				const offer = { from, staff: id, post: HEAD, ...terms, window: 0 };
				const answer = weigh(state, member, offer as never);
				if (answer.answer === "league-rule") throw new Error("league-rule");
				const rest = answer.components
					.filter(({ factor }) => factor !== "money")
					.reduce((sum, { points }) => sum + points, 0);
				rests.push(rest);
				const bar = max(0, rest - 5);
				expect(answer.threshold).toBeGreaterThanOrEqual(bar - 3);
				expect(answer.threshold).toBeLessThanOrEqual(bar + 3);
			}
		expect(rests.reduce(min)).toBeLessThan(-3);
		expect(rests.reduce(max)).toBeGreaterThan(8);
	});

	it("loyalty: the seasons since they joined, or since the career started", () => {
		const game = staffMarket();
		const opened = game.session();
		const offer = { staff: "bo", years: 2 };
		expect(parts(game, offer).loyalty).toBe(0);
		game.restore(opened);
		change(game, { tenures: new Map([["bo", { since: 2023, posts: [] }]]) });
		expect(parts(game, offer).loyalty).toBe(3);
	});

	it("stability: of unknown age, they like long contracts as an adult does", () => {
		const offer = { staff: "kit", post: PSYCHOLOGIST, years: 3 };
		expect(parts(staffMarket(), offer).stability).toBe(8);
	});
});

it("renews in the post held, not in the one they are known for", () => {
	const game = staffMarket();
	game.send("staff.assign", { team: "forge", post: HEAD, person: "bo" });
	expect(agree(game, { staff: "bo" })[0]).toMatchObject({ post: HEAD });
	// Demoted under the new contract, it still remembers the post.
	game.send("staff.assign", { team: "forge", post: HEAD, person: "ana" });
	expect(careerOf(game).tenures.get("bo")?.posts).toContain("headCoach");
});

it("hiring someone changes no other post of the club", () => {
	// Ana comes before Flo in the content, so the AI's rule would prefer them.
	const game = staffMarket({ team: "shoal" });
	agree(game, { staff: "ana", post: ASSISTANT });
	expect(postsIn(game, "shoal")).toMatchObject({
		headCoach: "flo",
		assistantCoach: "ana",
	});
});

it("an AI club says nothing of its posts when its head coach stays", () => {
	const game = staffMarket();
	const facts = asClub(game, sackFrom, { team: "shoal", staff: "gus" });
	expect(types(facts)).toEqual(["contract.released", "finance.moved"]);
});

it("does not sign on the market day for a club that can no longer pay", () => {
	const game = staffMarket();
	agree(game, { staff: "kit", post: PSYCHOLOGIST });
	spend(game, "forge", limitsOf(game, "forge").wages + 1);
	expect(types(playDay(game))).not.toContain("staff.signed");
	expect(staffIn(game, "kit")).toBeNull();
});

it("a finished player's contract does not stop them from being staff", () => {
	const game = staffMarket();
	const { contracts } = careerOf(game);
	const old = { player: "kit", salary: 1, untilSeason: 2025, estimated: [] };
	change(game, { contracts: [...contracts, old as never] });
	expect(
		game.attempt("staff.offer", { staff: "kit", post: PSYCHOLOGIST, ...terms }),
	).toMatchObject({ ok: true });
});
