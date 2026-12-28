import {
	type CareerFinances,
	type ClubBudget,
	careerFinances,
	encodeFact,
	financeFacts,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { loadRealCareerContent } from "../content";
import { leagueFinances } from "../content/league-finances";
import { boardLimits } from "../finance/season-finances";
import { idiv, min, roundHalfEven } from "../math/int";
import type { Career } from "./career";
import {
	careerCore,
	type Fact,
	forgeAt,
	playToTheEnd,
	reread,
} from "./career.fixtures";
import { toNextSeries } from "./continue.fixtures";

// Plan 30, #1612: the board of every club sets its two limits in each
// preseason, the user may ask for more once, and the money of the season is
// the fold of its `finance.*` facts, with and without closing the career.

type Game = ReturnType<typeof careerCore>;
type Club = ClubBudget & { team: string };

const start = { team: "forge", content: "fictional", seed: 7 } as const;
const wrongAction = { ok: false, error: { code: "wrong-action" } };

const careerOf = (game: Game): Career => {
	const { career } = game.session().state;
	if (!career) throw new Error("no career");
	return career;
};
const change = (game: Game, patch: Partial<Career>) => {
	const session = game.session();
	const career = { ...careerOf(game), ...patch };
	game.restore({ ...session, state: { ...session.state, career } });
};
const view = (game: Game) =>
	game.query("career.finances", {}) as unknown as CareerFinances;
const ofFinance = (facts: readonly Fact[]) =>
	facts.filter(({ type }) => type.startsWith("finance."));
const budgetsIn = (facts: readonly Fact[]) => {
	const [set, ...more] = facts.filter(
		({ type }) => type === "finance.budgetSet",
	);
	if (!set || more.length) throw new Error("not one budget");
	return set as unknown as { season: number; clubs: Club[] };
};
const budgetOf = (facts: readonly Fact[], team = "forge") => {
	const club = budgetsIn(facts).clubs.find((row) => row.team === team);
	if (!club) throw new Error(`no budget of ${team}`);
	return club;
};

/** Seasons played once: a session is a value, so each test goes on apart. */
const played = new Map<
	number,
	{ session: ReturnType<Game["session"]>; facts: Fact[] }
>();
/** A career at its first final stop, with every player of Forge at `level`. */
function finished(level: number) {
	const game = careerCore({ fictional: forgeAt(level, 50) });
	const known = played.get(level);
	if (known) game.restore(known.session);
	const facts = known?.facts ?? [
		...game.send("career.create", start),
		...playToTheEnd(game, "forge"),
	];
	played.set(level, { session: game.session(), facts });
	return { game, facts: [...facts] };
}

function created(patch: Partial<Career> = {}) {
	const game = careerCore({ fictional: forgeAt() });
	const facts = game.send("career.create", start);
	change(game, patch);
	return { game, facts };
}

describe("the budgets of the preseason (B2, H1)", { timeout: 60_000 }, () => {
	it("sets the limits of every club in one fact when the career starts", () => {
		const { game, facts } = created();
		const fact = facts.find(({ type }) => type === "finance.budgetSet");
		expect(financeFacts.schema.safeParse(fact).success).toBe(true);
		const { season, clubs } = budgetsIn(facts);
		expect(season).toBe(2026);
		expect(clubs.map(({ team }) => team).sort()).toEqual(
			[...(game.season()?.season?.graph.teams.keys() ?? [])].sort(),
		);
		const own = budgetOf(facts);
		expect(own.transferBudget.parts).toMatchObject({
			objectives: 0,
			carryover: 0,
		});
		expect(careerFinances.parse(view(game))).toEqual({
			season: 2026,
			team: "forge",
			income: own.income,
			transferBudget: {
				value: own.transferBudget.value,
				parts: { ...own.transferBudget.parts, granted: 0 },
			},
			wageCap: own.wageCap,
			wages: expect.any(Object),
			contracts: expect.any(Array),
			moved: expect.any(Object),
			reserved: { transfers: 0, wages: 0 },
			left: expect.any(Object),
			leagueCap: null,
			wageLimit: expect.any(Object),
			request: null,
			canAsk: expect.any(Number),
		});
	});

	it("reads the last real season in the first year, within a small fact", () => {
		const game = careerCore();
		const facts = game.send("career.create", { team: "T1", seed: 7 });
		const { clubs } = budgetsIn(facts);
		const wins = loadRealCareerContent()
			.previousSeason?.teams.filter(({ team }) => team === "T1")
			.reduce((sum, row) => sum + row.wins, 0);
		const { prizes } = budgetOf(facts, "T1").income.parts;
		expect(wins).toBeGreaterThan(0);
		expect(prizes).toBe((wins ?? 0) * 9590);
		expect(clubs.length).toBeGreaterThan(50);
		const fact = facts.find(({ type }) => type === "finance.budgetSet");
		if (!fact) throw new Error("no fact");
		// One per season: far under the 64 MB a real year may take.
		expect(encodeFact(fact).length).toBeLessThan(40_000);
		// The LCK has a cap of its own, which nobody publishes (P2, #1622).
		const { leagueCap, wages } = view(game);
		const { salaryCap = 0 } = leagueFinances("LCK");
		expect(leagueCap).toEqual({
			value: salaryCap,
			estimated: true,
			left: salaryCap - wages.value,
		});
	});

	it.each([
		[0, "half of the budget"],
		[100, "nothing"],
	] as const)(
		"with Forge at %i, its objectives take %s, and half of what was left carries over",
		(level, cut) => {
			const { game, facts } = finished(level);
			const before = budgetOf(facts).transferBudget.value;
			const closed = game.season()?.season;
			const next = game.send("career.nextSeason", {});
			const { income, transferBudget } = budgetOf(next);
			const { base, objectives, carryover } = transferBudget.parts;
			expect(budgetsIn(next).season).toBe(2027);
			expect(0 - objectives).toBe(cut === "nothing" ? 0 : idiv(base, 2));
			// Nothing was spent.
			expect(carryover).toBe(min(roundHalfEven(before, 2), base + objectives));
			const records = [...(closed?.records.values() ?? [])];
			const won = records.reduce(
				(sum, { teams, score }) => sum + (score[teams.indexOf("forge")] ?? 0),
				0,
			);
			expect(income.parts.prizes).toBe(
				won * leagueFinances("rift-league").prizePerWin,
			);
			// The AI's clubs go by the same rule.
			for (const { transferBudget } of budgetsIn(next).clubs)
				expect(transferBudget.parts.carryover).toBeGreaterThan(0);
		},
	);

	it("D1, A1: from the second season each club has its fans, and the sponsors follow", () => {
		const { game, facts } = finished(100);
		const opening = budgetsIn(facts).clubs;
		const { bySeed } = leagueFinances("rift-league");
		const [first] = bySeed;
		if (!first) throw new Error("no tariffs");
		const total = (clubs: readonly Club[]) =>
			clubs.reduce((sum, { income }) => sum + income.parts.fans, 0);
		for (const club of opening) expect(club).not.toHaveProperty("fans");
		const { clubs } = budgetsIn(game.send("career.nextSeason", {}));
		expect(total(clubs)).toBe(total(opening));
		for (const { team, income, fans } of clubs) {
			const before = budgetOf(facts, team).income.parts.fans;
			const parts = Object.values(fans?.parts ?? {});
			expect(parts).toHaveLength(5);
			expect(parts.reduce((sum, part) => sum + part, before)).toBe(
				income.parts.fans,
			);
			expect(Object.values(income.parts).reduce((a, b) => a + b)).toBe(
				income.value,
			);
			// Never over what the sponsors of that many fans can pay.
			expect(income.parts.sponsorship * first.fans).toBeLessThan(
				income.parts.fans * first.sponsorship,
			);
		}
		// Forge won everything, so its fans grow and nobody else has its place.
		expect(budgetOf(facts).income.parts.fans).toBeLessThan(
			clubs.find(({ team }) => team === "forge")?.income.parts.fans ?? 0,
		);
		expect(clubs.map(({ fans }) => fans?.place).sort()).toEqual([1, 2, 3, 4]);
	});

	it("H2: a season played to its end has no other finance fact", () => {
		const { facts } = finished(100);
		expect(ofFinance(facts).map(({ type }) => type)).toEqual([
			"finance.budgetSet",
		]);
	});

	it("keeps the numbers of the club the user arrives at in the middle of a season", () => {
		const { game, facts } = created();
		playDay(game);
		const shoal = budgetOf(facts, "shoal");
		const moved = takeOver(game, "shoal");
		expect(ofFinance(moved)).toEqual([]);
		expect(view(game)).toMatchObject({
			team: "shoal",
			income: shoal.income,
			wageCap: shoal.wageCap,
			transferBudget: { value: shoal.transferBudget.value },
			request: null,
			canAsk: null,
		});
	});
});

/** Plays the next day with series, the user's series too. */
function playDay(game: Game) {
	toNextSeries(game);
	const { day } = game.query("season.overview", {}) as { day: number };
	game.send("season.playDay", { day });
	const pending = game.season()?.season?.pending;
	if (pending) game.send("season.simulateSeries", { series: pending });
}

function takeOver(game: Game, team: string) {
	const offerId = `offer-${team}`;
	change(game, {
		offers: [{ offerId, team, expires: 300, kind: "preseason" }],
	});
	return game.send("career.acceptOffer", { offerId });
}

describe("asking the board for more (A1 to A3)", () => {
	it("answers once, in one fact, and adds it to the transfer budget alone", () => {
		const { game } = created();
		const before = view(game);
		const session = game.session();
		const facts = game.send("finance.askMore", {});
		expect(facts).toHaveLength(1);
		expect(financeFacts.schema.safeParse(facts[0]).success).toBe(true);
		const [answer] = facts as [Fact & { position: number }];
		const { type: _, position: __, ...request } = answer;
		expect(request).toMatchObject({
			team: "forge",
			asked: before.canAsk,
			trust: 10_000,
			reputation: (
				game.query("career.overview", {}) as {
					reputation: { value: number };
				}
			).reputation.value,
		});
		const after = view(game);
		const granted = Number(facts[0]?.granted);
		expect(granted).toBeGreaterThan(0);
		expect(after).toEqual({
			...before,
			transferBudget: {
				value: before.transferBudget.value + granted,
				parts: { ...before.transferBudget.parts, granted },
			},
			left: {
				...before.left,
				transfers: before.left.transfers + granted,
			},
			request,
			canAsk: null,
		});
		expect(game.attempt("finance.askMore", {})).toMatchObject(wrongAction);
		// A retry of the same command changes nothing more (A3).
		game.restore(session);
		expect(game.send("finance.askMore", {})).toEqual(facts);
	});

	it("changes nothing else when the board turns it down", () => {
		const { game } = created({
			history: [failed(2024), failed(2025)],
			records: [{ season: 2025, level: 0, placement: 4, teams: 4, titles: [] }],
		});
		const before = careerOf(game);
		const limits = before.finances && boardLimits(before.finances, "forge");
		const [fact] = game.send("finance.askMore", {});
		expect(fact).toMatchObject({ granted: 0, trust: 0, reputation: 0 });
		const { finances, ...rest } = careerOf(game);
		const { finances: _, ...was } = before;
		expect(rest).toEqual(was);
		expect(finances && boardLimits(finances, "forge")).toEqual(limits);
	});

	it("is only for the preseason, and for a user with a club", () => {
		const { game } = created();
		const opened = game.session();
		change(game, { sacked: { season: 2026, reason: "grave" } });
		expect(game.attempt("finance.askMore", {})).toMatchObject(wrongAction);
		expect(view(game)).toBeNull();
		game.restore(opened);
		playDay(game);
		expect(view(game).canAsk).toBeNull();
		expect(game.attempt("finance.askMore", {})).toMatchObject(wrongAction);
		expect(careerCore().query("career.finances", {})).toBeNull();
	});

	it("does not give a second request to a user who changes club", () => {
		const { game } = created();
		const [fact] = game.send("finance.askMore", {});
		const shoal = careerOf(game).finances?.clubs.get("shoal")?.budget;
		takeOver(game, "shoal");
		expect(view(game)).toMatchObject({
			team: "shoal",
			request: { team: "forge", granted: fact?.granted },
			canAsk: null,
			transferBudget: {
				value: shoal?.transferBudget.value,
				parts: { granted: 0 },
			},
		});
		expect(game.attempt("finance.askMore", {})).toMatchObject(wrongAction);
	});

	it("A2: with the sacking off, the board that forgives every season still counts them here", () => {
		const history = [failed(2024), failed(2025)].map((season) => ({
			...season,
			protected: true,
		}));
		const trust = (sacking: boolean) => {
			const { game } = created({ sacking, history });
			return game.send("finance.askMore", {})[0]?.trust;
		};
		expect(trust(false)).toBe(0);
		// The trust the user sees, full while its seasons are protected.
		expect(trust(true)).toBe(10_000);
	});
});

const failed = (season: number) => ({
	season,
	objectives: [
		{ id: "spring", met: false },
		{ id: "summer", met: false },
	],
});

describe("a career read back (H3)", { timeout: 60_000 }, () => {
	const finances = (game: Game) => careerOf(game).finances;
	const reopen = (game: Game, facts: readonly Fact[]) => {
		const session = game.session();
		game.restore({ ...session, state: reread(session.state, facts) });
	};

	it("has the same money right after the budgets, the request and the change of season", () => {
		const { game, facts } = finished(0);
		const check = () => {
			const live = finances(game);
			reopen(game, facts);
			expect(finances(game)).toEqual(live);
		};
		check();
		facts.push(...game.send("career.nextSeason", {}));
		check();
		facts.push(...game.send("finance.askMore", {}));
		expect(finances(game)?.request).not.toBeNull();
		check();
	});

	it("folds what moved during the season, for players and staff", () => {
		const { game, facts } = created();
		const move = (kind: string, amount: number, person: object) => ({
			type: "finance.moved",
			position: facts.length,
			team: "forge",
			kind,
			amount,
			...person,
			counterpart: "shoal",
		});
		facts.push(move("transfer", 700, { player: "shoal-top" }));
		facts.push(move("buyout", 200, { staff: "shoal-coach" }));
		reopen(game, facts);
		const money = finances(game);
		expect(money && boardLimits(money, "forge")?.moves).toEqual([
			{ kind: "transfer", amount: 700 },
			{ kind: "buyout", amount: 200 },
		]);
	});

	it.each([1, 2])(
		"saved before the budgets, in its season %i: asks, closes and carries over as if it had never closed",
		(year) => {
			const { game, facts: all } = year === 1 ? created() : finished(0);
			const first = new Map(
				budgetsIn(all).clubs.map(({ team, income }) => [team, income.parts]),
			);
			if (year === 2) all.push(...game.send("career.nextSeason", {}));
			const live = finances(game);
			const facts = all.filter(({ type }) => type !== "finance.budgetSet");
			reopen(game, facts);
			const derived = finances(game);
			// What the board set, but for a carry-over nobody told and, in the
			// second season, for the fans: such a career never moved them, so
			// they stay at their seed's until its next preseason (#2014).
			expect(derived?.clubs.size).toBe(live?.clubs.size);
			const cuts = new Set<boolean>();
			for (const [team, { budget }] of derived?.clubs ?? []) {
				const set = live?.clubs.get(team)?.budget;
				if (!set) throw new Error(`no budget of ${team}`);
				if (year === 2) {
					const { prizes } = set.income.parts;
					expect(budget).not.toHaveProperty("fans");
					expect(budget.income.parts).toEqual({
						...first.get(team),
						prizes,
					});
					// The board cuts and allows the same shares of that income: with
					// one objective, missing it takes half of the base.
					const { transferBudget, wageCap, income } = budget;
					const { base, objectives } = transferBudget.parts;
					const cut = set.transferBudget.parts.objectives !== 0;
					expect(base).toBe(roundHalfEven(income.value, 5));
					expect(objectives < 0).toBe(cut);
					cuts.add(cut);
					if (cut) expect(-objectives).toBe(idiv(base, 2));
					expect(transferBudget).toEqual({
						value: base + objectives,
						parts: { base, objectives, carryover: 0 },
					});
					expect(wageCap.parts.base).toBe(roundHalfEven(income.value * 3, 5));
					expect(wageCap.value).toBe(
						wageCap.parts.base + wageCap.parts.leagueMinimum,
					);
					continue;
				}
				const { value, parts } = set.transferBudget;
				expect(budget).toEqual({
					...set,
					transferBudget: {
						value: value - parts.carryover,
						parts: { ...parts, carryover: 0 },
					},
				});
			}

			if (year === 2) expect(cuts).toEqual(new Set([true, false]));

			facts.push(...game.send("finance.askMore", {}));
			const asked = game.session();
			reopen(game, facts);
			const reopened = game.session();
			expect(finances(game)).toEqual(asked.state.career?.finances);
			const next = [asked, reopened].map((session) => {
				game.restore(session);
				playToTheEnd(game, "forge");
				return budgetsIn(game.send("career.nextSeason", {})).clubs;
			});
			expect(next[1]).toEqual(next[0]);
			const own = next[0]?.find(({ team }) => team === "forge");
			expect(own?.transferBudget.parts.carryover).toBeGreaterThan(0);
		},
	);
});
