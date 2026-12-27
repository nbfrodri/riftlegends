import type { Role, Side } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import pros from "../../content/real/pro-barons.json";
import siege from "../../content/real/pro-base.json";
import leads from "../../content/real/pro-leads.json";
import { SCALE } from "../../math";
import { CONTEST_IDS } from "../../rng/scopes";
import { createRng } from "../../rng/streams";
import { lazy } from "../../test/lazy";
import { gap } from "../calibration/band-math";
import { matchSetup } from "../fixtures/setup";
import { fellInhibitor } from "../map-state";
import { chanceWithin } from "../minute-chance";
import { gameSecond } from "../player-state";
import { VARIABLE } from "../schedule";
import { createMatch, type MatchState } from "../state";
import { aimsBaron, aimsElder, RATE_GOT } from "./baron-choice";
import { baronChance, elderChance, objectiveContests } from "./objectives";

const created = lazy(() => createMatch(matchSetup()));

const minute = (at: number, taken = 0): MatchState => {
	const state = created();
	return {
		...state,
		minute: at,
		blue: { ...state.blue, barons: taken },
		objectives: { ...state.objectives, baron: 0 },
	};
};

/** Minute 28 with those players down: side, role, second of the death and of the return. */
type Death = readonly [Side, Role, number, number];
const fallen = (
	deaths: readonly Death[],
	over: Partial<MatchState> = {},
): MatchState => {
	const state = { ...minute(28), ...over };
	const players = {
		blue: { ...state.blue.players },
		red: { ...state.red.players },
	};
	for (const [side, role, diedAt, respawnAt] of deaths)
		players[side][role] = { ...players[side][role], diedAt, respawnAt };
	return {
		...state,
		blue: { ...state.blue, players: players.blue },
		red: { ...state.red, players: players.red },
	};
};

describe("how often a baron is taken without a won fight (#1254)", () => {
	const chance = (at: number, taken = 0) =>
		baronChance(minute(at, taken), gameSecond(at, 0));

	/** As `chance` a second after picking off a rival for 40 s. */
	const afterPick = (at: number, taken = 0) => {
		const died = gameSecond(at, 0);
		return baronChance(
			fallen([["red", "top", died, died + 40]], minute(at, taken)),
			died + 1,
		);
	};

	const level = pros.gold.picked;
	it.each([
		["with nobody picked off", "quiet", chance, undefined],
		["after picking off a rival with level gold", "picked", afterPick, level],
	] as const)(
		"O19 · %s, at the pros' rate of each span over what the simulation gets of a draw, the first apart from the rest (#2005, #2069)",
		(_, kind, own, gold) => {
			// Minute 21 starts at 20:00: one minute in each span.
			const spans = { first: [21, 22, 25, 26, 31], later: [28, 31] };
			for (const [order, taken] of [
				["first", 0],
				["later", 1],
			] as const) {
				// It was the top who fell, not the jungler (#2073).
				const top = kind === "picked" ? leads.baronAfterPick.restBp : SCALE;
				const even = ((gold?.[order].levelBp ?? SCALE) * top) / (SCALE * SCALE);
				const rates = pros[kind][order].map((span) => span.perMinuteBp * even);
				const measured = spans[order].map((at) => own(at, taken));
				expect(rates).toHaveLength(measured.length);
				for (const [i, rate] of rates.entries())
					expect(
						gap(measured[i] as number, (rate * SCALE) / RATE_GOT[kind][order]),
						`${order} ${i}`,
						// One for each rounding: the gold's, the jungler's and the draw's.
					).toBeLessThanOrEqual(2);
				expect(measured).toEqual([...measured].sort((a, b) => a - b));
			}
		},
	);

	it("after picking off a rival but the jungler with level gold it is contested in 3 to 18 % of the minutes with the first one, by span, and in some 26 % with a later one (#2069, #2073)", () => {
		const percent = (at: number, taken = 0) => afterPick(at, taken) / 100;
		const first = [21, 22, 25, 26, 31].map((at) => percent(at));
		for (const [i, expected] of [2.7, 5.4, 9.2, 12.5, 18.0].entries())
			expect(gap((100 * (first[i] ?? 0)) / expected, 100)).toBeLessThan(5);
		for (const at of [28, 31]) expect(gap(percent(at, 1), 26)).toBeLessThan(2);
	});

	it("each span holds until the next one starts", () => {
		// Minute 22 is the one from 21:00.
		expect(chance(24)).toBe(chance(22));
		expect(chance(30)).toBe(chance(26));
		expect(chance(45)).toBe(chance(31));
		expect(chance(30, 1)).toBe(chance(26, 1));
	});

	describe("while the winner of the last fight has more players up, for 60 s at most", () => {
		const died = gameSecond(28, 0);
		const usual = baronChance(minute(28), died);
		const picked = baronChance(
			fallen([["red", "top", died, died + 40]]),
			died + 1,
		);
		const one: Death = ["red", "top", died, died + 40];

		// The pros' counts leave those seconds out: the winner has chosen at the
		// end of the fight, and no window needs to be open.
		it("for a minute after a team fight that left its winner with more up only he takes it, level again or not (#2005)", () => {
			const fought = { fought: died };
			for (const after of [1, 39, 40, 60])
				expect(baronChance(fallen([one], fought), died + after)).toBe(0);
			expect(baronChance(fallen([one], fought), died + 61)).toBe(usual);
			// A kill right after it is still the same fight, and its minute goes on.
			const next: Death = ["red", "mid", died + 10, died + 60];
			expect(baronChance(fallen([one, next], fought), died + 70)).toBe(0);
			expect(baronChance(fallen([one, next], fought), died + 71)).toBe(usual);
		});

		it("a fight won with nobody more up at its end leaves the baron as any other minute", () => {
			const before: Death[] = [
				["blue", "mid", died - 30, died + 60],
				["blue", "bot", died - 30, died + 60],
			];
			expect(
				baronChance(fallen([...before, one], { fought: died }), died + 20),
			).toBe(usual);
		});

		it("nor does anyone contest the elder out of that window (#1951)", () => {
			const fought = { fought: died };
			const any = elderChance(minute(28), died + 39);
			expect(any).toBeGreaterThan(0);
			expect(elderChance(fallen([one], fought), died + 39)).toBe(0);
			expect(elderChance(fallen([one], fought), died + 40)).toBe(any);
			// A pick leaves it as any other minute.
			expect(elderChance(fallen([one]), died + 39)).toBe(any);
		});

		it("after a kill out of one it is contested at the pros' rate of that minute (#1982)", () => {
			expect(picked).toBeGreaterThan(usual);
			expect(baronChance(fallen([one]), died + 39)).toBe(picked);
			expect(baronChance(fallen([one]), died + 40)).toBe(usual);
			// Before it, and an even trade.
			expect(baronChance(fallen([one]), died)).toBe(usual);
			const even: Death = ["blue", "mid", died + 15, died + 60];
			expect(baronChance(fallen([one, even]), died + 20)).toBe(usual);
			// 16 s later it is another kill, red's: level until red's own is back.
			const later: Death = ["blue", "mid", died + 16, died + 70];
			expect(baronChance(fallen([one, later]), died + 20)).toBe(usual);
			expect(baronChance(fallen([one, later]), died + 41)).toBe(picked);
			// A long death: 60 s after it the minute is any other.
			const long: Death = ["red", "top", died, died + 90];
			expect(baronChance(fallen([long]), died + 60)).toBe(picked);
			expect(baronChance(fallen([long]), died + 61)).toBe(usual);
			// The fight before it is over and its window spent.
			expect(baronChance(fallen([one], { fought: died - 16 }), died + 5)).toBe(
				picked,
			);
		});

		it("never both: with a window open the kill adds none", () => {
			const window = {
				side: "blue" as const,
				at: died + 30,
				until: died + 40,
				lead: 1,
				started: false,
			};
			expect(baronChance(fallen([one], { window }), died + 20)).toBe(0);
		});

		it("says why they went, with a mark of no points, only for the side that picked him off (#1982)", () => {
			const barons = (second: number) =>
				Array.from({ length: 1200 }, (_, seed) => {
					const state = fallen([one]);
					return objectiveContests(VARIABLE)
						.filter(({ id }) => id === CONTEST_IDS.baron)
						.flatMap((contest) =>
							contest.resolve(
								{ ...state, context: { ...state.context, seed } },
								createRng(seed),
								second,
							),
						);
				}).flat();
			const marked = (e: { causes: readonly { key: string }[] }) =>
				e.causes.some(({ key }) => key === "afterPick");
			// He is back 40 s after it.
			const after = barons(20);
			const alone = barons(50);
			expect(after.length).toBeGreaterThan(100);
			expect(alone.length).toBeGreaterThan(20);
			expect(alone.filter(marked)).toEqual([]);
			expect(after.filter(marked)).toEqual(
				after.filter((e) => e.side === "blue" && !e.steal),
			);
			expect(after.some((e) => e.side === "red")).toBe(true);
		});
	});

	it("a minute it is up only in part has its part of the chance", () => {
		const state = minute(28);
		const late: MatchState = {
			...state,
			objectives: { ...state.objectives, baron: gameSecond(28, 40) },
		};
		expect(baronChance(late, gameSecond(28, 45))).toBe(
			chanceWithin(baronChance(state, gameSecond(28, 45)), 20),
		);
	});
});

describe("whether the winner of a fight goes for the baron (#1254)", () => {
	const ended = gameSecond(28, 0);
	const at = gameSecond(28, 10);
	/** A fight blue won at 28:00 with `lead` more players up and red's back at `back`. */
	const won = (lead: number, over: Partial<MatchState> = {}, back = at + 60) =>
		fallen(
			(["top", "mid", "bot", "support", "jungle"] as const)
				.slice(0, lead)
				.map((role) => ["red", role, ended, back] as const),
			{ fought: ended, ...over },
		);
	const closed = minute(28);
	const inhibitor = {
		red: {
			...closed.red,
			...fellInhibitor(
				closed.red,
				"mid",
				gameSecond(27, 30),
				gameSecond(32, 30),
			),
		},
	};
	const seeds = Array.from({ length: 4000 }, (_, seed) => seed);

	/** The share of the matches in which blue goes for it. */
	const goes = (aims: typeof aimsBaron, state: MatchState, second = at) =>
		seeds.filter((seed) =>
			aims({ ...state, context: { ...state.context, seed } }, "blue", second),
		).length / seeds.length;
	/** The pros' takes a minute with the numbers of a won fight. */
	const aMinute = ([taken = 0, seconds = 1]: readonly number[]) =>
		(taken * 60) / seconds;

	it.each([
		["the first", {}, pros.fights.first[3]],
		["a later one", { blue: minute(28, 1).blue }, pros.fights.later],
	])(
		"more often the more players it left up, for %s, and more than the pros take it: a try is not a take (#2005)",
		(_, over, cells) => {
			const shares = [1, 2, 3, 4].map((lead) =>
				goes(aimsBaron, won(lead, over)),
			);
			const [one = 0, two = 0, three = 0, four = 0] = shares;
			expect(one).toBeLessThan(two);
			expect(two).toBeLessThanOrEqual(three);
			expect(gap(three, four)).toBeLessThan(0.03);
			for (const [i, share] of [one, two, three].entries()) {
				const [taken = 0, fights = 1] = cells?.[i] ?? [];
				expect(share).toBeGreaterThan(taken / fights - 0.03);
			}
		},
	);

	it("chooses once per fight, by the players up as it ended: neither the wait nor a rival back changes it (#2005)", () => {
		const back = won(2, {}, ended + 20);
		const answers = seeds
			.slice(0, 200)
			.map((seed) =>
				[5, 15, 25, 59].map((after) =>
					aimsBaron(
						{ ...back, context: { ...back.context, seed } },
						"blue",
						ended + after,
					),
				),
			);
		for (const answer of answers) expect(new Set(answer).size).toBe(1);
		expect(new Set(answers.flat())).toEqual(new Set([true, false]));
	});

	it("in the next minute it is still the same choice, and another fight is another", () => {
		const chosen = (seed: number, over: Partial<MatchState>) => {
			const state = won(2, over);
			return aimsBaron(
				{ ...state, context: { ...state.context, seed } },
				"blue",
				at,
			);
		};
		const some = seeds.slice(0, 200);
		const first = some.map((seed) => chosen(seed, {}));
		expect(some.map((seed) => chosen(seed, { minute: 29 }))).toEqual(first);
		expect(some.map((seed) => chosen(seed, { fought: ended + 1 }))).not.toEqual(
			first,
		);
	});

	it("with the rival's base open, hardly ever goes for a baron, whatever its margin (#1951)", () => {
		const shares = [1, 2, 3, 4].map((lead) => {
			const state = won(lead);
			return goes(aimsBaron, {
				...state,
				red: { ...inhibitor.red, players: state.red.players },
			});
		});
		expect(new Set(shares).size).toBe(1);
		expect(shares[0]).toBeGreaterThan(0);
		// A window tries more than once a minute.
		expect(shares[0]).toBeLessThan(aMinute(siege.pits.baron));
	});

	it("goes for an elder nearly always with the base shut, and seldom with it open (#1951)", () => {
		const { elderOpen, elderShut } = siege.pits;
		const [shut, open] = [closed, { ...closed, ...inhibitor }].map((state) =>
			goes(aimsElder, state),
		);
		expect(gap(shut as number, aMinute(elderShut))).toBeLessThan(0.1);
		expect(gap(open as number, aMinute(elderOpen))).toBeLessThan(0.03);
	});
});
