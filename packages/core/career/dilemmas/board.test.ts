import { describe, expect, it } from "vitest";
import { type Fact, forgeAt, sackable } from "../career.fixtures";
import { keptOf, mailOf } from "../mail/mail.fixtures";
import { sign, spend } from "../market.fixtures";
import { clubFinances, seasonWages } from "../market-budget";
import { careerOf, change } from "../prestige.fixtures";
import { dayOf } from "../waiting";
import { calendarDay } from "../weeks";
import { DILEMMAS } from "./catalogue";
import {
	type AskedGame,
	answer,
	askedCareer,
	openOf,
	stepUntil,
	tells,
	untilAsked,
} from "./cycle.fixtures";
import { split } from "./dilemmas.fixtures";
import type { Target } from "./shape";

// The golden of the decisions (plan 55, §6 step 6; #2089): a career for each
// row of the board, with when it comes, the figures of each option and how it
// ends. It is a snapshot apart from the goldens of the simulation, because a
// figure of the plan can change without another `SIM_VERSION`.

const rowsOf = (id: string) => DILEMMAS.filter((row) => row.id === id);

/** Forge's board asks for each of `targets` in its split of this season. */
function askFor(game: AskedGame, ...targets: readonly Target[]) {
	const { career } = careerOf(game);
	change(game, {
		objectives: career.objectives.map((objective, split) => {
			const target = targets[split];
			return objective.kind === "placement" && target
				? { ...objective, target }
				: objective;
		}),
	});
}

/** A year of more than half missed: another one sacks. */
const BAD_YEAR = [
	{
		season: 2025,
		objectives: [true, false, false].map((met, n) => ({ id: `${n}`, met })),
	},
];

/** Forge is said to have won today a split where it had not to be last. */
function winsSplit(game: AskedGame) {
	const { career, season } = careerOf(game);
	const day = calendarDay(season.year, dayOf(career.season));
	const event = { kind: "objectiveMet" as const, day, placement: 1 };
	const events = [{ ...event, asked: split("notLast") }];
	change(game, { dilemmas: { ...career.dilemmas, events } });
}

/** What a decision moves or ends, among all that a command tells. */
const OF_DECISIONS = [
	"dilemma.answered",
	"dilemma.settled",
	"finance.adjusted",
	"career.objectiveChanged",
	"career.objectiveResolved",
	"career.sacked",
];
const ofDecisions = (facts: readonly Fact[]) =>
	facts
		.filter(({ type }) => OF_DECISIONS.includes(type))
		.map(({ position: _, ...fact }) => fact);

const settled = tells("dilemma.settled");
const judged = tells("career.objectiveResolved");

/** What answering `option` does, and what comes until `isOver`, if it ends. */
function told(
	game: AskedGame,
	option: string,
	isOver?: (facts: readonly Fact[]) => boolean,
	before: (game: AskedGame) => void = () => {},
) {
	const answered = ofDecisions(answer(game, option));
	if (!isOver) return { answered };
	before(game);
	const from = game.told.length;
	stepUntil(game, isOver);
	return { answered, later: ofDecisions(game.told.slice(from)) };
}

const missOf = (game: AskedGame) =>
	Object.fromEntries(openOf(game).options.map(({ id, miss }) => [id, miss]));

describe("D1, the challenge", () => {
	/** Asked not to be last, Forge wins the first split, or is said to. */
	function challenged(level = 100, sacking = true) {
		const game = askedCareer({
			...{ rows: rowsOf("board-challenge"), level, sacking },
		});
		askFor(game, "notLast", "notLast");
		if (level === 0) winsSplit(game);
		untilAsked(game);
		return game;
	}

	it("comes with the verdict of a split", () => {
		expect(openOf(challenged())).toMatchSnapshot();
	});

	it.each([
		["accept", "met", 100, judged],
		["accept", "missed", 0, judged],
		["no-advance", "kept", 100, settled],
		["no-advance", "broken", 0, settled],
		["wages", "at once", 100, undefined],
	] as const)("ends as %s says, %s", (option, _, level, isOver) => {
		expect(told(challenged(level), option, isOver)).toMatchSnapshot();
	});

	it.each([
		["brings the sacking closer", true, sackable([]).history, "trust"],
		["only counts in the year nobody is sacked", true, [], "counts"],
		["only counts with the sacking off", false, [], "counts"],
	] as const)("B3: warns that a miss %s", (_, sacking, history, miss) => {
		const game = challenged(100, sacking);
		change(game, { history });
		expect(missOf(game)).toEqual({
			...{ accept: miss, "no-advance": undefined, wages: undefined },
		});
	});

	/** The user's board, once it has given `mets` and waits for two more. */
	function judgedSoFar(game: AskedGame, ...mets: readonly boolean[]) {
		const { career } = careerOf(game);
		const [first] = career.objectives;
		if (!first) throw new Error("nothing asked");
		const named = (id: string) => ({ ...first, id });
		const given = mets.map((met, n) => ({
			...{ objective: `given-${n}`, met, placement: 1 },
		}));
		change(game, {
			history: sackable([]).history,
			objectives: [
				...given.map(({ objective }) => named(objective)),
				...[named("split"), named("season")],
			],
			verdicts: given as never,
		});
	}

	it("B3: does not say that a miss takes trust if it takes none", () => {
		const game = challenged();
		judgedSoFar(game, true, true);
		expect(missOf(game).accept).toBe("counts");
	});

	it("B3: says that it can sack if the next one repeats a bad year", () => {
		const game = challenged();
		judgedSoFar(game, true);
		expect(missOf(game).accept).toBe("trust");
		change(game, { history: BAD_YEAR });
		expect(missOf(game)).toEqual({
			...{ accept: "sacking", "no-advance": undefined, wages: undefined },
		});
	});

	it("names the place reached and the one asked for, here and in the mail", () => {
		const game = challenged();
		const figures = { place: 1, asked: "notLast" };
		expect(openOf(game).figures).toEqual(figures);
		const letter = ({ kind }: { kind: string }) => kind === "dilemma";
		const waiting = mailOf(game as never).filter(letter);
		answer(game, "wages");
		const kept = keptOf(game as never, game.told).messages.filter(letter);
		expect([...waiting, ...kept]).toMatchObject([{ figures }, { figures }]);
	});
});

describe("D2, the last chance", () => {
	/**
	 * Forge is always the third of six: after a bad year, it misses the final of
	 * the first split by one place, which alone does not sack (#2236), and would
	 * reach the top four of the second one.
	 */
	function inDanger(sacking = true, best = ["shoal", "breakwater"]) {
		const game = askedCareer({
			...{ rows: rowsOf("last-chance"), sacking },
			content: forgeAt(50, (team) => (best.includes(team) ? 100 : 0), 6),
		});
		change(game, { history: BAD_YEAR });
		askFor(game, "final", "top4");
		if (sacking) untilAsked(game);
		return game;
	}

	it("comes with a missed split", () => {
		expect(openOf(inDanger())).toMatchSnapshot();
	});

	it.each([
		["stake-the-job", judged],
		["need-time", judged],
		["same-squad", settled],
	] as const)("ends as %s says", (option, isOver) => {
		expect(told(inDanger(), option, isOver)).toMatchSnapshot();
	});

	it("B3: after an objective missed, says that the next one can sack", () => {
		const game = inDanger();
		expect(missOf(game)).toEqual({
			"stake-the-job": "sacking",
			"need-time": "sacking",
			"same-squad": "sacking",
		});
		answer(game, "stake-the-job");
		// It is the worst ending: third again is a near miss, and the board waits.
		expect(tells("career.sacked")(stepUntil(game, judged))).toBe(false);
	});

	it("ends in the sacking if the job at stake is lost by far", () => {
		// Fifth of six: far from the final, which the stake asks for again.
		const four = ["shoal", "breakwater", "sunspoke", "nightjar"];
		const game = inDanger(true, four);
		expect(careerOf(game).career.sacked).toBeNull();
		answer(game, "stake-the-job");
		const told = ofDecisions(stepUntil(game, judged));
		expect(told).toMatchObject([
			{ type: "career.objectiveResolved", met: false },
			{ type: "career.sacked", reason: "grave" },
		]);
		expect(careerOf(game).career.sacked).toMatchObject({ reason: "grave" });
	});

	it("never comes with the sacking off", () => {
		const game = inDanger(false);
		stepUntil(game, tells("season.created"));
		expect(tells("dilemma.opened")(game.told)).toBe(false);
	});
});

describe("D5, the wages that do not fit", () => {
	const money = (game: AskedGame) => {
		const { career, season } = careerOf(game);
		const club = clubFinances({ career, season }, "forge");
		if (!club) throw new Error("no budget");
		return { wages: seasonWages(club).value, wageCap: club.wageCap };
	};
	/** Forge starts its second season with more wages than cap. */
	function overCap() {
		const game = askedCareer({
			...{ rows: rowsOf("wages-over-cap"), sacking: false },
		});
		const { wages, wageCap } = money(game);
		spend(game as never, "forge", wageCap - wages + 1_000_000);
		untilAsked(game);
		return game;
	}
	const cut = (game: AskedGame) =>
		sign(game as never, "forge-mid", { salary: 60_000 });

	it("comes in the preseason", () => {
		expect(openOf(overCap())).toMatchSnapshot();
	});

	it.each([
		["move-money", "at once", undefined, undefined],
		["promise-cuts", "kept", settled, cut],
		["promise-cuts", "broken", settled, undefined],
	] as const)("ends as %s says, %s", (option, _, isOver, before) => {
		expect(told(overCap(), option, isOver, before)).toMatchSnapshot();
	});

	it("names the wages and the cap, whatever they are when it is read", () => {
		const game = overCap();
		const figures = money(game);
		expect(figures.wages).toBeGreaterThan(figures.wageCap);
		expect(openOf(game).figures).toEqual(figures);
		cut(game);
		expect(openOf(game).figures).toEqual(figures);
	});

	it("B3: warns of nothing, because no option changes an objective", () => {
		expect(Object.values(missOf(overCap()))).toEqual([undefined, undefined]);
	});
});
