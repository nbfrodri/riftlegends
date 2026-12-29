import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { SCALE } from "../../math/fixed";
import { abs } from "../../math/int";
import type { Fact } from "../career.fixtures";
import { NO_ROWS } from "../player-record";
import { careerOf, change } from "../prestige.fixtures";
import { clubNow } from "./club-now";
import {
	type AskedGame,
	askedBy,
	askedCareer,
	dilemmaOf,
	noteEvent,
	openOf,
	reopen,
	settledIn,
	stepUntil,
	take,
	tells,
} from "./cycle.fixtures";
import { club } from "./dilemmas.fixtures";
import { oddsOf, REACHED } from "./odds";
import { offerOption } from "./offer";
import type { BetOn, Option, Situation } from "./shape";

// Bets with fair stakes, their odds and who wins them (plan 55, P5 and P6;
// #2088).

const bet = (on: BetOn, share = 400): Omit<Option, "id"> => ({
	later: { bet: on, stake: { kind: "transfers", share } },
});

/** A week never brings it: the tests ask. */
const ROW = [
	askedBy("objectiveMissed", {
		when: { event: "objectiveMissed", all: ["inDanger"] },
	}),
];
const paid = (facts: readonly Fact[]) =>
	facts.find(({ type }) => type === "finance.adjusted")?.amount;

describe("a fair stake (P5)", () => {
	const later = (on: BetOn, odds: number, share: number) =>
		offerOption(
			{ ...bet(on, share), id: "bet" },
			club({ odds: { [on]: odds } }),
		)?.later;
	const shareOf = (effects: readonly { kind: string; share?: number }[] = []) =>
		effects[0]?.share ?? 0;

	it("pays by its odds what it costs by the others, to a point", async () => {
		await fc.assert(
			fc.property(
				fc.constantFrom<BetOn>("qualify", "final", "nextSeries"),
				fc.integer({ min: 1500, max: 7000 }),
				fc.integer({ min: 10, max: 1500 }),
				(on, odds, share) => {
					const ends = later(on, odds, share);
					const [won, lost] = [shareOf(ends?.kept), -shareOf(ends?.broken)];
					expect(won).toBeGreaterThan(0);
					expect(lost).toBeGreaterThan(0);
					expect(won + lost).toBe(share);
					expect(abs(won * odds - lost * (SCALE - odds))).toBeLessThanOrEqual(
						SCALE,
					);
				},
			),
		);
	});

	it("is not offered outside 15 to 70 %", async () => {
		const unfair = fc.oneof(
			fc.integer({ min: 0, max: 1499 }),
			fc.integer({ min: 7001, max: SCALE }),
		);
		await fc.assert(
			fc.property(unfair, (odds) => {
				expect(later("final", odds, 400)).toBeUndefined();
			}),
		);
	});
});

describe("the odds by place", () => {
	it("never rise further down the league", () => {
		for (const row of Object.values(REACHED))
			expect([...row].sort((a, b) => b - a)).toEqual(row);
	});

	/** The career's odds, with Forge `place`th of its league in the ranking. */
	function oddsAt(game: AskedGame, place: number) {
		const { career, season } = careerOf(game);
		const rivals = [...season.graph.teams.keys()].filter((t) => t !== "forge");
		const order = [
			...rivals.slice(0, place - 1),
			"forge",
			...rivals.slice(place - 1),
		];
		const points = new Map(order.map((team, n) => [team, 1600 - 10 * n]));
		const { setup } = game.session().state;
		const past = () => ({
			...{ rankingPoints: () => points, recordRows: () => NO_ROWS },
			managerRows: () => ({ managers: [], placings: [], honours: [] }),
			trajectoryRows: () => ({ trajectory: [], honours: [] }),
		});
		return oddsOf({ setup: { ...setup, past }, career });
	}
	const reaching = (game: AskedGame) => {
		const { career, season } = careerOf(game);
		const formats = season.formats.map((format) => ({
			...format,
			slots: [{ to: "worlds" }] as never,
		}));
		change(game, {
			season: { ...career.season, season: { ...season, formats } },
		});
		return game;
	};

	it("come from the table by the place in the ranking of its league", () => {
		const game = reaching(askedCareer({ rows: ROW }));
		for (const place of [1, 2, 3, 4])
			expect(oddsAt(game, place)).toMatchObject({
				final: REACHED.final[place - 1],
				qualify: REACHED.qualify[place - 1],
			});
	});

	it("are not known once the split or the league has started", () => {
		const game = reaching(askedCareer({ rows: ROW, sacking: false }));
		stepUntil(game, () => (careerOf(game).season.records.size ?? 0) > 0);
		expect(oddsAt(game, 2)).not.toHaveProperty("final");
		expect(oddsAt(game, 2)).not.toHaveProperty("qualify");
		stepUntil(game, tells("career.objectiveResolved"));
		expect(oddsAt(game, 2)).toHaveProperty("final");
		expect(oddsAt(game, 2)).not.toHaveProperty("qualify");
	});

	it("are not known in a league that sends nobody anywhere", () => {
		expect(oddsAt(askedCareer({ rows: ROW }), 2)).not.toHaveProperty("qualify");
	});

	it("of the next series are those of the ranking", () => {
		const game = askedCareer({ rows: ROW, sacking: false });
		expect(oddsAt(game, 1).nextSeries).toBeGreaterThan(5000);
		expect(oddsAt(game, 4).nextSeries).toBeLessThan(5000);
	});
});

describe("who wins", () => {
	const odds = { qualify: 3000, final: 3000, nextSeries: 3000 };

	it.each([
		["nextSeries", 100, "won"],
		["nextSeries", 0, "lost"],
		["final", 100, "won"],
		["final", 0, "lost"],
	] as const)("%s at level %i: %s, once", (on, level, outcome) => {
		const game = askedCareer({ level, rows: ROW, sacking: false });
		const { id } = take(game, bet(on), [], odds);
		const { career } = careerOf(game);
		expect(reopen(game).career?.dilemmas).toEqual(career.dilemmas);
		const facts = stepUntil(game, tells("dilemma.settled"));
		expect(settledIn(facts)).toEqual([{ id, outcome }]);
		expect(Number(paid(facts)) > 0).toBe(outcome === "won");
		const played = [...careerOf(game).season.records.values()].filter(
			({ teams }) => teams.includes("forge"),
		);
		if (on === "nextSeries") expect(played).toHaveLength(1);
		stepUntil(game, () => careerOf(game).season.year === 2028);
		expect(settledIn(game.told)).toHaveLength(1);
	});

	it("qualify: won with a place in any of them, lost without", () => {
		const settle = (qualified: boolean) => {
			const game = askedCareer({ rows: ROW, sacking: false });
			const { career, season } = careerOf(game);
			const { id } = take(game, bet("qualify"), [], odds);
			const formats = season.formats.map((format) => ({
				...format,
				slots: [{ to: "worlds" }] as never,
			}));
			const place = { from: "rift-league", to: "worlds", team: "forge" };
			const qualifications = new Map(
				qualified ? [["worlds", place as never]] : [],
			);
			change(game, {
				season: {
					...career.season,
					season: { ...season, formats, qualifications },
				},
			});
			const facts = stepUntil(game, tells("dilemma.settled"));
			return { id, settled: settledIn(facts) };
		};
		const won = settle(true);
		expect(won.settled).toEqual([{ id: won.id, outcome: "won" }]);
		const lost = settle(false);
		expect(lost.settled).toEqual([{ id: lost.id, outcome: "lost" }]);
	});

	it("is lost if the season ends without the club in that split", () => {
		const game = askedCareer({ rows: ROW, sacking: false });
		const { id } = take(game, bet("final"), [], odds);
		const { career } = careerOf(game);
		const promises = career.dilemmas.promises.map((promise) => ({
			...promise,
			objective: "rift-league/autumn",
		}));
		change(game, { dilemmas: { ...career.dilemmas, promises } });
		const facts = stepUntil(game, tells("dilemma.settled"));
		expect(settledIn(facts)).toEqual([{ id, outcome: "lost" }]);
		expect(game.query("season.overview", {}).day).toBeNull();
	});
});

describe("a bet on the next series (P6)", () => {
	const row = (event: "objectiveMet" | "preseason"): Situation =>
		askedBy(event, {
			until: "nextSeries",
			neverRests: true,
			options: [
				{ ...bet("nextSeries"), id: "bet" },
				{ id: "less", effects: [{ kind: "transfers", share: -200 }] },
				{ id: "more", effects: [{ kind: "transfers", share: 200 }] },
			],
		});

	it("closes as that series starts, before its preview", () => {
		const game = askedCareer({ rows: [row("preseason")], sacking: false });
		stepUntil(game, (facts) => {
			if (careerOf(game).season.pending) noteEvent(game);
			return tells("dilemma.opened")(facts);
		});
		const { id, until } = openOf(game);
		expect(until).toBe("nextSeries");
		expect(game.told.at(-1)?.type).toBe("dilemma.opened");
		stepUntil(game, () => !!careerOf(game).season.pending);
		const answers = game.told.filter(({ type }) => type === "dilemma.answered");
		expect(answers).toEqual([expect.objectContaining({ id, option: null })]);
		expect(dilemmaOf(game)).toBeNull();
	});

	it("comes only as the day of the user's own series closes", () => {
		const game = askedCareer({ rows: [row("preseason")], sacking: false });
		const { career, season } = careerOf(game);
		// The offseason closes days, but no series of the user's stops them.
		const event = {
			kind: "preseason" as const,
			day: clubNow(career)?.day ?? 0,
		};
		change(game, {
			dilemmas: { ...career.dilemmas, events: [event] },
		});
		expect(season.records.size).toBe(0);
		stepUntil(game, () => !!careerOf(game).season.pending);
		expect(tells("dilemma.opened")(game.told)).toBe(false);
	});
});
