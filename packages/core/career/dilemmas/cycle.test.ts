import { describe, expect, it } from "vitest";
import type { Fact } from "../career.fixtures";
import { enrich } from "../market.fixtures";
import { midDay } from "../market-commands";
import { careerOf, change } from "../prestige.fixtures";
import { saveCareer } from "../saved-career";
import { dayOf } from "../waiting";
import { calendarDay } from "../weeks";
import { DILEMMAS } from "./catalogue";
import {
	type AskedGame,
	answer,
	askedBy,
	askedCareer,
	dilemmaOf,
	openOf,
	ROWS,
	reopen,
	step,
	stepUntil,
	tells,
	typesOf,
	untilAsked,
} from "./cycle.fixtures";

// The cycle of a decision in the career (plan 55, §6 step 4; #2087): it opens
// in its pass, is answered with a command, lapses on its own and is saved.

const dilemmasOf = (game: AskedGame) => careerOf(game).career.dilemmas;
const finances = (game: AskedGame) =>
	game.query("career.finances", {}) as unknown as {
		transferBudget: { value: number };
		wageCap: { value: number };
		adjusted?: { dilemma: string; kind: string; amount: number }[];
	};
const of = (facts: readonly Fact[], type: string) =>
	facts.filter((fact) => fact.type === type);
const has = (type: string) => (game: AskedGame) =>
	game.told.some((fact) => fact.type === type);

describe("when it opens", () => {
	it("opens as the day of the verdict closes, with its figures", () => {
		const game = askedCareer();
		const facts = untilAsked(game);
		const [fact] = of(facts, "dilemma.opened");
		const { day } = fact as unknown as { day: number };
		expect(of(game.told, "career.objectiveResolved")).toHaveLength(1);
		expect(fact).toMatchObject({
			id: `dilemma-2026-${day}-forge`,
			situation: "on-objectiveMet",
			team: "forge",
			about: [],
			text: 0,
		});
		const open = openOf(game);
		expect(open).toMatchObject({
			id: fact?.id,
			asker: "board",
			until: "secondSeries",
		});
		expect(open.options.map(({ id }) => id)).toEqual([
			"spend",
			"save",
			"later",
		]);
		// Each as it was offered, with what only counts until it is answered.
		expect(open.options).toMatchObject(fact?.options as object[]);
	});

	it("K4: waits for the day to close", () => {
		const game = askedCareer();
		stepUntil(game, tells("career.objectiveResolved"), 1);
		// Whatever the command that gives the verdict, no day is half played.
		if (!tells("dilemma.opened")(game.told)) untilAsked(game, 1);
		const { season } = careerOf(game).career;
		expect(season.dayLog).toBeUndefined();
		expect(season.season?.pending).toBeUndefined();
		const whole = askedCareer();
		untilAsked(whole);
		expect(typesOf(game.told)).toEqual(typesOf(whole.told));
	});

	it("K4: not between two series of a playoffs day of the user's", () => {
		const game = askedCareer();
		stepUntil(game, () => {
			const { pending } = careerOf(game).season;
			return pending?.includes("playoffs") ?? false;
		});
		const { career } = careerOf(game);
		const events = [
			{
				kind: "preseason" as const,
				day: calendarDay(2026, dayOf(career.season)),
			},
		];
		change(game, { dilemmas: { ...career.dilemmas, open: null, events } });
		// The other semifinal of the day is still to play.
		const { pending } = careerOf(game).season;
		const own = game.send("season.simulateSeries", { series: pending });
		expect(midDay(careerOf(game).career.season)).toBe(true);
		expect(typesOf(own)).not.toContain("dilemma.opened");
		expect(typesOf(step(game))).toContain("dilemma.opened");
	});

	it("asks nothing without dilemmas to bring, nor saves anything", () => {
		const game = askedCareer({ rows: [] });
		stepUntil(game, tells("season.created"));
		expect(has("dilemma.opened")(game)).toBe(false);
		expect(saveCareer(game.session().state).state).not.toContain("dilemmas");
	});

	it("opens in the preseason, in the block of `career.nextSeason`", () => {
		const game = askedCareer({ rows: [askedBy("preseason")] });
		const facts = untilAsked(game);
		expect(typesOf(facts)[0]).toBe("season.created");
		const reached = of(facts, "career.dayReached")[0]?.day as number;
		expect(reached).toBeLessThan(0);
		expect(of(facts, "dilemma.opened")[0]).toMatchObject({
			id: `dilemma-2027-${reached}-forge`,
			day: reached,
		});
	});

	it("D1 opens with the catalogue's own rows", () => {
		// Asked for the playoffs, it wins the first split.
		const game = askedCareer({ rows: DILEMMAS });
		const { career } = careerOf(game);
		change(game, {
			objectives: career.objectives.map((objective) =>
				objective.kind === "placement"
					? { ...objective, target: "notLast" }
					: objective,
			),
		});
		const [fact] = of(untilAsked(game), "dilemma.opened");
		expect(fact).toMatchObject({
			situation: "board-challenge",
			objective: "rift-league/summer",
		});
		const facts = answer(game, "accept");
		expect(typesOf(facts)).toEqual([
			"dilemma.answered",
			"finance.adjusted",
			"career.objectiveChanged",
		]);
		expect(facts[2]).toMatchObject({
			team: "forge",
			season: 2026,
			objective: "rift-league/summer",
			dilemma: fact?.id,
		});
		const changed = careerOf(game).career.objectives.find(
			({ id }) => id === "rift-league/summer",
		);
		expect(changed).toMatchObject({ target: facts[2]?.target });
	});
});

describe("the answer", () => {
	it("R1: applies the figures it opened with, whatever happens since", () => {
		const game = askedCareer();
		untilAsked(game);
		const [spend] = openOf(game).options;
		enrich(game as never, "forge");
		const before = finances(game);
		const facts = answer(game, "spend");
		expect(typesOf(facts)).toEqual([
			"dilemma.answered",
			"finance.adjusted",
			"finance.adjusted",
		]);
		expect(of(facts, "finance.adjusted").map(({ amount }) => amount)).toEqual(
			spend?.effects.map((effect) => "amount" in effect && effect.amount),
		);
		const after = finances(game);
		const [cost, cap] = after.adjusted ?? [];
		expect(after.transferBudget.value).toBe(
			before.transferBudget.value + (cost?.amount ?? 0),
		);
		expect(after.wageCap.value).toBe(before.wageCap.value + (cap?.amount ?? 0));
		expect(dilemmaOf(game)).toBeNull();
	});

	it("R3: each effect is one line of its system, with the decision", () => {
		const game = askedCareer();
		untilAsked(game);
		const { id } = openOf(game);
		answer(game, "spend");
		expect(finances(game).adjusted).toMatchObject([
			{ kind: "transfers", dilemma: id, situation: "on-objectiveMet" },
			{ kind: "wageCap", dilemma: id, situation: "on-objectiveMet" },
		]);
	});

	it("R2: saying nothing and «no comment» leave the same", () => {
		const said = askedCareer();
		untilAsked(said);
		const facts = answer(said, null);
		expect(facts).toMatchObject([{ type: "dilemma.answered", option: null }]);
		const silent = askedCareer();
		untilAsked(silent);
		stepUntil(said, tells("season.created"));
		stepUntil(silent, tells("season.created"));
		const systems = (game: AskedGame) =>
			game.told
				.filter(({ type }) => /^(finance|market|contract)\./.test(type))
				.map(({ position: _, ...fact }) => fact);
		expect(systems(silent)).toEqual(systems(said));
		expect(of(silent.told, "dilemma.answered")[0]).toMatchObject({
			option: null,
		});
	});

	it("leaves what it promised pending, and the room of the club taken", () => {
		const game = askedCareer();
		untilAsked(game);
		const { id } = openOf(game);
		const facts = answer(game, "later");
		expect(facts).toMatchObject([
			{ type: "dilemma.answered", option: "later" },
			{ type: "finance.adjusted", season: 2027 },
		]);
		expect(dilemmasOf(game)).toMatchObject({
			promises: [{ dilemma: id, on: { kind: "noSignings" }, season: 2026 }],
			reserved: { forge: { next: { transfers: { low: 0, high: 300 } } } },
		});
		// Both ends of the promise are still possible.
		stepUntil(game, tells("season.created"));
		expect(dilemmasOf(game).reserved).toMatchObject({
			forge: { this: { transfers: { low: 0, high: 300 } } },
		});
	});

	it("R5: refuses what is no longer possible, and says why", () => {
		const game = askedCareer();
		untilAsked(game);
		const [spend] = openOf(game).options;
		const [cost] = spend?.effects ?? [];
		if (cost?.kind !== "transfers") throw new Error("no cost");
		const left = finances(game).transferBudget.value + cost.amount + 1;
		game.move({
			type: "finance.moved",
			team: "forge",
			kind: "release",
			amount: left,
			player: "forge-sub",
		});
		expect(openOf(game).options.map(({ blocked }) => blocked)).toEqual([
			"transfers",
			undefined,
			undefined,
		]);
		const { id } = openOf(game);
		const refused = game.attempt("dilemma.answer", { id, option: "spend" });
		expect(refused).toMatchObject({
			ok: false,
			error: { code: "over-budget" },
		});
		expect(openOf(game).id).toBe(id);
		expect(answer(game, "save")).toHaveLength(2);
	});

	it("R5: never changes an objective already resolved", () => {
		const game = askedCareer({
			rows: [
				askedBy("objectiveMet", {
					options: [
						{ id: "easier", effects: [{ kind: "target", to: "down" }] },
						{ id: "money", effects: [{ kind: "transfers", share: 200 }] },
					],
				}),
			],
		});
		untilAsked(game);
		const { objective } = openOf(game);
		const { career } = careerOf(game);
		change(game, {
			verdicts: [
				...career.verdicts,
				{ objective: String(objective), met: true, placement: 1 },
			],
		});
		const { id, options } = openOf(game);
		expect(options.map(({ blocked }) => blocked)).toEqual([
			"objective",
			undefined,
		]);
		expect(game.attempt("dilemma.answer", { id, option: "easier" }).ok).toBe(
			false,
		);
	});

	it("R7: refuses an answer to nothing, to another or with no such option", () => {
		const game = askedCareer();
		const ask = (id: string, option: string) =>
			game.attempt("dilemma.answer", { id, option });
		expect(ask("dilemma-1", "save").ok).toBe(false);
		untilAsked(game);
		const { id } = openOf(game);
		expect(ask("dilemma-1", "save").ok).toBe(false);
		expect(ask(id, "nothing").ok).toBe(false);
		expect(ask(id, "save").ok).toBe(true);
		expect(ask(id, "save").ok).toBe(false);
	});

	it("can be given with a series of the user's waiting", () => {
		const game = askedCareer();
		untilAsked(game);
		stepUntil(game, () => !!careerOf(game).season.pending);
		expect(answer(game, "save")).toHaveLength(2);
	});
});

describe("how it ends on its own", () => {
	it("lapses as the user's second series since it opened starts", () => {
		const game = askedCareer({ rows: [askedBy("preseason")] });
		untilAsked(game);
		const { id } = openOf(game);
		const starts: boolean[] = [];
		stepUntil(game, (facts) => {
			if (careerOf(game).season.pending) starts.push(!!dilemmaOf(game));
			return tells("dilemma.answered")(facts);
		});
		expect(starts).toEqual([true, false]);
		expect(of(game.told, "dilemma.answered")).toMatchObject([
			{ id, option: null },
		]);
	});

	it("lasts until the next series once the first of the two starts", () => {
		const game = askedCareer({ rows: [askedBy("preseason")] });
		untilAsked(game);
		expect(openOf(game).until).toBe("secondSeries");
		stepUntil(game, () => !!careerOf(game).season.pending);
		expect(openOf(game).until).toBe("nextSeries");
	});

	it("says the last day to answer it once the series has a date", () => {
		const game = askedCareer({ rows: [askedBy("preseason")] });
		untilAsked(game);
		const { day } = openOf(game);
		stepUntil(game, () => !!careerOf(game).season.pending);
		expect(openOf(game).day).toBe(day);
		step(game);
		expect(openOf(game).day).toBe(day);
		const facts = stepUntil(game, tells("dilemma.answered"));
		const second = careerOf(game).season.pending;
		expect(facts).not.toEqual([]);
		const schedule = game.query("competition.schedule", {}) as unknown as {
			id: string;
			day: number;
		}[];
		expect(schedule.find((slot) => slot.id === second)?.day).toBe(
			(day ?? 0) + 1,
		);
	});

	it("lapses with the season if no series is left", () => {
		const game = askedCareer({ level: 0 });
		untilAsked(game);
		const { id } = openOf(game);
		const facts = stepUntil(game, tells("dilemma.answered"));
		expect(typesOf(facts)[0]).toBe("season.created");
		expect(of(facts, "dilemma.answered")).toMatchObject([{ id, option: null }]);
	});
});

describe("a career with decisions", () => {
	it("K1: opens again the same, whatever it was at", () => {
		const game = askedCareer({ level: 0 });
		stepUntil(game, tells("career.objectiveResolved"));
		const saved = () => {
			const back = reopen(game);
			expect(back.career?.dilemmas).toEqual(dilemmasOf(game));
			expect(saveCareer(back)).toEqual(saveCareer(game.session().state));
		};
		saved();
		if (!dilemmaOf(game)) untilAsked(game);
		saved();
		answer(game, "later");
		saved();
		stepUntil(game, tells("season.created"));
		saved();
	});

	it("K2: opens one saved before them, with nothing asked", () => {
		const game = askedCareer({ rows: [] });
		stepUntil(game, tells("career.objectiveResolved"));
		const { state } = game.session();
		game.restore({
			...game.session(),
			state: { ...state, setup: { ...state.setup, dilemmas: ROWS } },
		});
		expect(dilemmaOf(game)).toBeNull();
		step(game);
		expect(dilemmaOf(game)).toBeNull();
	});

	/** Takes the bench of Shoal, today. */
	function leave(game: AskedGame) {
		const offerId = "offer-shoal";
		change(game, {
			offers: [{ team: "shoal", offerId, kind: "vacancy", expires: 400 }],
		});
		return game.send("career.acceptOffer", { offerId });
	}

	it("K5: the money and the objectives stay with the club", () => {
		const game = askedCareer();
		untilAsked(game);
		answer(game, "later");
		const { id } = of(game.told, "dilemma.opened")[0] as { id?: string };
		const facts = leave(game);
		expect(of(facts, "dilemma.settled")).toMatchObject([
			{
				...{ id, outcome: "void", reason: "clubLeft", team: "forge" },
				...{ situation: "on-objectiveMet", on: { kind: "noSignings" } },
			},
		]);
		expect(dilemmasOf(game)).toMatchObject({ promises: [], events: [] });
		expect(finances(game).adjusted).toBeUndefined();
		const next = stepUntil(game, tells("season.created"));
		const [set] = of(next, "finance.budgetSet");
		expect(set?.adjusted).toMatchObject([{ team: "forge", dilemma: id }]);
	});

	it("K5: a question nobody answered goes with the manager", () => {
		const game = askedCareer();
		untilAsked(game);
		const { id } = openOf(game);
		const [end, ...others] = of(leave(game), "dilemma.settled");
		expect(end).toMatchObject({
			...{ id, outcome: "void", reason: "clubLeft", team: "forge" },
			situation: "on-objectiveMet",
		});
		expect(end).not.toHaveProperty("on");
		expect(others).toEqual([]);
		expect(dilemmaOf(game)).toBeNull();
	});

	it("K5, K7: a sacked manager owes nothing and is asked nothing", () => {
		const game = askedCareer({ level: 0 });
		untilAsked(game);
		answer(game, "later");
		const { id } = of(game.told, "dilemma.opened")[0] as { id?: string };
		// Still pending in the second year, the first one that can sack them.
		const { dilemmas } = careerOf(game).career;
		const promises = dilemmas.promises.map((promise) => ({
			...promise,
			until: calendarDay(2028, 0),
		}));
		change(game, { dilemmas: { ...dilemmas, promises } });
		const sacked = stepUntil(game, tells("career.sacked"));
		expect(of(sacked, "dilemma.settled")).toMatchObject([
			{ id, outcome: "void", reason: "sacked" },
		]);
		const asked = of(game.told, "dilemma.opened").length;
		const paid = of(game.told, "finance.budgetSet").at(-1);
		expect(paid?.adjusted).toMatchObject([{ team: "forge", dilemma: id }]);
		for (let commands = 0; commands < 10; commands++) {
			if (game.query("season.overview", {}).day === null) break;
			change(game, { offers: [] });
			step(game);
		}
		expect(of(game.told, "dilemma.opened")).toHaveLength(asked);
		expect(dilemmasOf(game).past).toHaveLength(asked);
	});

	it("K8: a season forgets its count, but not who asked last", () => {
		const rows = ROWS.map((one) => ({ ...one, neverRests: true as const }));
		const game = askedCareer({ rows });
		untilAsked(game);
		stepUntil(game, tells("season.created"));
		const { past } = dilemmasOf(game);
		expect(past[0]?.season).toBe(2026);
		expect(past.at(-1)?.season).toBe(2027);
		stepUntil(game, tells("season.created"));
		expect(dilemmasOf(game).past.map(({ season }) => season)).not.toContain(
			2026,
		);
	});

	it("X2: tells the next of the three texts each time", () => {
		const game = askedCareer({
			rows: [
				askedBy("preseason", { neverRests: true, family: "manager" }),
				askedBy("objectiveMet", { neverRests: true }),
			],
		});
		const texts = () =>
			of(game.told, "dilemma.opened")
				.filter(({ situation }) => situation === "on-preseason")
				.map(({ text }) => text);
		for (let season = 0; season < 4; season++)
			stepUntil(game, tells("season.created"));
		expect(texts()).toEqual([0, 1, 2, 0]);
	}, 60_000);
});
