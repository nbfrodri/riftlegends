import { describe, expect, it } from "vitest";
import type { Fact } from "../career.fixtures";
import { madeRequest } from "../mail/mail.fixtures";
import {
	contractIn,
	enrich,
	negotiationOf,
	offerBy,
	sign,
	teamOf,
} from "../market.fixtures";
import { careerOf, change } from "../prestige.fixtures";
import { dayOf } from "../waiting";
import { calendarDay } from "../weeks";
import {
	type AskedGame,
	answer,
	askedAbout,
	askedBy,
	dilemmaOf,
	noteEvent,
	openOf,
	step,
	typesOf,
	untilAsked,
} from "./cycle.fixtures";

// What the career's own commands do to its decisions (plan 55, R4 to R6, S5
// and S6; #2087): who leaves, what is promised and when a day has its pass.

const SUB = "forge-sub";

/** Forge lets him go for free, as someone without a contract. */
const withoutContract = (game: AskedGame, id: string) =>
	change(game, {
		contracts: careerOf(game).career.contracts.filter(
			(contract) =>
				!("player" in contract
					? contract.player === id
					: contract.staff === id),
		),
	});

/** Shoal pays for him and he goes. */
function sell(game: AskedGame) {
	enrich(game as never, "shoal");
	offerBy(game as never, {
		from: "shoal",
		player: SUB as never,
		fee: (contractIn(game as never, SUB)?.buyout ?? 0) - 1,
		salary: 900_000,
		years: 2,
	});
	const { offerId } = negotiationOf(game as never, SUB, "shoal") ?? {};
	return game.send("market.answer", { offerId, answer: "sell" });
}

const release = (game: AskedGame) =>
	game.send("contract.release", { player: SUB });

const EXITS: readonly [string, string, (game: AskedGame) => readonly Fact[]][] =
	[
		["market.answer", SUB, sell],
		["contract.release", SUB, release],
		[
			"staff.release",
			"cy",
			(game) => game.send("staff.release", { staff: "cy" }),
		],
		[
			"contract.release, without a contract",
			SUB,
			(game) => {
				withoutContract(game, SUB);
				return release(game);
			},
		],
		[
			"staff.release, without a contract",
			"cy",
			(game) => {
				withoutContract(game, "cy");
				return game.send("staff.release", { staff: "cy" });
			},
		],
	];

const weekOn = (game: AskedGame) => {
	const facts: Fact[] = [];
	for (let day = 0; day < 8; day++) facts.push(...step(game));
	return facts;
};

/** Asked about `about` while the window is open, before any pass. */
function openAbout(game: AskedGame, about: readonly string[]) {
	const { career } = careerOf(game);
	const open = {
		...{ id: "dilemma-2026--1-forge", situation: "on-preseason" },
		...{ about, text: 0, begun: false },
		options: ["yes", "no"].map((id) => ({ id, effects: [] })),
	};
	change(game, { dilemmas: { ...career.dilemmas, events: [], open } });
	return open;
}

describe("whom it is about leaves (R6)", () => {
	it.each(EXITS)("after it opened: %s", (_, person, leave) => {
		const game = askedAbout([]);
		const { id } = openAbout(game, [person]);
		const facts = leave(game);
		expect(
			facts.filter(({ type }) => type === "dilemma.settled"),
		).toMatchObject([{ id, outcome: "void", reason: "personLeft" }]);
		expect(dilemmaOf(game)).toBeNull();
	});

	it.each(EXITS)("before it opens: %s", (_, person, leave) => {
		const game = askedAbout([person]);
		leave(game);
		expect(typesOf(weekOn(game))).not.toContain("dilemma.opened");
	});

	it.each([
		["ends", 2026, false],
		["goes on", 2030, true],
	] as const)(
		"with the season, if his contract %s",
		(_, untilSeason, isAsked) => {
			const game = askedAbout([], [askedBy("objectiveMissed")]);
			sign(game as never, SUB, { untilSeason });
			while (game.query("season.overview", {}).day !== null) step(game);
			const { career } = careerOf(game);
			// As if the season had ended just before the window of November.
			const day = calendarDay(2027, -46);
			const events = [{ kind: "objectiveMissed" as const, day, about: [SUB] }];
			change(game, {
				dilemmas: { ...career.dilemmas, open: null, past: [], events },
			});
			const facts = game.send("career.nextSeason", {});
			expect(teamOf(game as never, SUB) === "forge").toBe(isAsked);
			expect(typesOf(facts).includes("dilemma.opened")).toBe(isAsked);
		},
	);

	it("asks about whoever stays", () => {
		const game = askedAbout([SUB]);
		expect(typesOf(weekOn(game))).toContain("dilemma.opened");
	});

	it("keeps what is about others", () => {
		const game = askedAbout(["forge-mid"]);
		release(game);
		expect(teamOf(game as never, SUB)).not.toBe("forge");
		untilAsked(game);
		expect(openOf(game).about).toEqual(["forge-mid"]);
	});
});

/** The next question of the same season, with something new every day. */
function askAgain(game: AskedGame) {
	do {
		noteEvent(game);
		step(game);
	} while (!dilemmaOf(game));
	expect(openOf(game).id).toMatch(/^dilemma-2026-/);
}

describe("what a pass reads of the career", () => {
	it("S6: asks nothing about somebody whose request waits", () => {
		const game = askedAbout([SUB]);
		const { market } = careerOf(game).career;
		const requests = [madeRequest({ player: SUB })] as never;
		change(game, { market: { ...market, requests } });
		expect(typesOf(weekOn(game))).not.toContain("dilemma.opened");
	});

	it("S5: offers nothing against a promise not yet settled", () => {
		const rows = [
			askedBy("preseason", { neverRests: true }),
			askedBy("preseason", { id: "other", neverRests: true, family: "staff" }),
		];
		const game = askedAbout([], rows);
		untilAsked(game);
		answer(game, "later");
		askAgain(game);
		expect(openOf(game).options.map(({ id }) => id)).toEqual(["spend", "save"]);
	});

	it("R4: leaves the room that an answer took", () => {
		const options = ["big", "small", "less"].map((id, n) => ({
			id,
			effects: [
				{ kind: "transfers" as const, share: [900, 100, -100][n] ?? 0 },
			],
		}));
		const rows = [
			askedBy("preseason", { options }),
			askedBy("preseason", { id: "other", options, family: "staff" }),
		];
		const game = askedAbout([], rows);
		untilAsked(game);
		answer(game, "big");
		askAgain(game);
		expect(openOf(game).options.map(({ id }) => id)).toEqual(["small", "less"]);
	});

	it("waits for the last day of the week that is played", () => {
		const game = askedAbout([]);
		// Monday 5 January, on which the window closes, and Friday 9.
		expect(typesOf(step(game))).not.toContain("dilemma.opened");
		expect(dayOf(careerOf(game).career.season)).toBe(4);
		untilAsked(game);
		expect(openOf(game).id).toBe("dilemma-2026-8-forge");
	});
});

it("R5: refuses a wage cap over that of the league", () => {
	const game = askedAbout([]);
	untilAsked(game);
	const { id } = openOf(game);
	game.move({
		...{ type: "finance.adjusted", team: "forge", season: 2026 },
		...{ kind: "wageCap", amount: 50_000_000, dilemma: "dilemma-1" },
	});
	// Only the real leagues have a cap: as if the club played in the LCK.
	const { career, season } = careerOf(game);
	const forge = season.graph.teams.get("forge");
	if (!forge) throw new Error("no club");
	const teams = new Map(season.graph.teams);
	teams.set("forge", { ...forge, competition: "LCK" as never });
	change(game, {
		season: {
			...career.season,
			season: { ...season, graph: { ...season.graph, teams } },
		},
	});
	const [spend] = openOf(game).options;
	expect(spend).toMatchObject({ id: "spend", blocked: "leagueCap" });
	expect(game.attempt("dilemma.answer", { id, option: "spend" })).toMatchObject(
		{
			ok: false,
			error: { code: "over-wage-cap" },
		},
	);
	expect(openOf(game).id).toBe(id);
});
