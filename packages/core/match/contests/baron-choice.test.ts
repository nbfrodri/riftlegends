import type { Role, Side } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import siege from "../../content/real/pro-base.json";
import timelines from "../../content/real/timelines.json";
import { min } from "../../math";
import { CONTEST_IDS } from "../../rng/scopes";
import { createRng } from "../../rng/streams";
import { gap } from "../calibration/band-math";
import { fictionalMatchContent } from "../fixtures/content";
import { matchSetup } from "../fixtures/setup";
import { fellInhibitor } from "../map-state";
import { chanceWithin } from "../minute-chance";
import { gameSecond } from "../player-state";
import { VARIABLE } from "../schedule";
import { createMatch, type MatchState } from "../state";
import { aimsBaron, aimsElder } from "./baron-choice";
import { baronChance, elderChance, objectiveContests } from "./objectives";

const { rules } = fictionalMatchContent;
const { baron: pro } = timelines.bands.k35;
const minute = (at: number, taken = 0): MatchState => {
	const state = createMatch(matchSetup());
	return {
		...state,
		minute: at,
		blue: { ...state.blue, barons: taken },
		objectives: { ...state.objectives, baron: 0 },
	};
};

describe("how often a baron is taken without a won fight (#1254)", () => {
	it("O19 · the rules are the pro ones, by span of the game", () => {
		const { baron } = rules.plays;
		for (const kind of ["first", "later"] as const)
			expect(baron[kind]).toEqual(pro.alone[kind].map((s) => s.perMinuteBp));
		for (const kind of ["first", "later"] as const)
			expect(baron.afterPick[kind]).toEqual(
				pro.afterPick[kind].map((s) => s.perMinuteBp),
			);
		const shares = (cells: readonly { bp: number }[]) =>
			cells.map(({ bp }) => bp);
		expect(baron.afterFight).toEqual({
			first: pro.afterFight.first.map(shares),
			later: pro.afterFight.later.map(shares),
		});
	});

	it.each([
		[21, 0],
		[25, 0],
		[26, 1],
		[30, 1],
		[31, 2],
		[45, 2],
	])("in minute %i the first and the rest read span %i", (at, span) => {
		const second = gameSecond(at, 0);
		const { first, later } = rules.plays.baron;
		expect(baronChance(minute(at), second)).toBe(first[span]);
		expect(baronChance(minute(at, 1), second)).toBe(later[span]);
	});

	describe("while the winner of the last fight has more players up, for 60 s at most", () => {
		const died = gameSecond(28, 0);
		const chance = rules.plays.baron.first[1];
		const picked = rules.plays.baron.afterPick.first[1];
		type Death = readonly [Side, Role, number, number];
		const fallen = (
			deaths: readonly Death[],
			over: Partial<MatchState> = {},
		): MatchState => {
			const state = minute(28);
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
				...over,
			};
		};
		const one: Death = ["red", "top", died, died + 40];

		// The pro chance leaves those seconds out, and the pro share of the baron
		// after a fight counts every take in them. The winner may have failed or
		// declined: no window needs to be open.
		it("after a team fight only its window takes it", () => {
			const fought = { fought: died };
			expect(baronChance(fallen([one], fought), died + 39)).toBe(0);
			expect(baronChance(fallen([one], fought), died + 40)).toBe(chance);
			// A kill right after it is still the same fight.
			const next: Death = ["red", "mid", died + 10, died + 60];
			expect(baronChance(fallen([one, next], fought), died + 20)).toBe(0);
		});

		it("nor does anyone contest the elder out of that window (#1951)", () => {
			const fought = { fought: died };
			const usual = elderChance(minute(28), died + 39);
			expect(usual).toBeGreaterThan(0);
			expect(elderChance(fallen([one], fought), died + 39)).toBe(0);
			expect(elderChance(fallen([one], fought), died + 40)).toBe(usual);
			// A pick leaves it as any other minute.
			expect(elderChance(fallen([one]), died + 39)).toBe(usual);
		});

		it("after a kill out of one it is contested at the pros' rate of that minute (#1982)", () => {
			expect(picked).toBeGreaterThan(chance);
			expect(baronChance(fallen([one]), died + 39)).toBe(picked);
			expect(baronChance(fallen([one]), died + 40)).toBe(chance);
			// Before it, and an even trade.
			expect(baronChance(fallen([one]), died)).toBe(chance);
			const even: Death = ["blue", "mid", died + 15, died + 60];
			expect(baronChance(fallen([one, even]), died + 20)).toBe(chance);
			// 16 s later it is another kill, red's: level until red's own is back.
			const later: Death = ["blue", "mid", died + 16, died + 70];
			expect(baronChance(fallen([one, later]), died + 20)).toBe(chance);
			expect(baronChance(fallen([one, later]), died + 41)).toBe(picked);
			// A long death: 60 s after it the minute is any other.
			const long: Death = ["red", "top", died, died + 90];
			expect(baronChance(fallen([long]), died + 60)).toBe(picked);
			expect(baronChance(fallen([long]), died + 61)).toBe(chance);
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
				Array.from({ length: 600 }, (_, seed) => {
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
			chanceWithin(rules.plays.baron.first[1], 20),
		);
	});
});

describe("whether the winner of a fight goes for the baron (#1254)", () => {
	const at = gameSecond(28, 10);
	const { first, later } = rules.plays.baron.afterFight;
	const closed = minute(28);
	const opened: MatchState = {
		...closed,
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

	it.each([
		["the first", closed, first[1]],
		["a later one", minute(28, 1), later[1]],
	])("draws the pro share of its margin for %s", (_, state, shares) => {
		for (const lead of [1, 2, 3, 5]) {
			const went = seeds.filter((seed) =>
				aimsBaron(
					{ ...state, context: { ...state.context, seed } },
					"blue",
					lead,
					at,
				),
			).length;
			const share = shares[min(lead, 3) - 1] as number;
			expect(gap(went / seeds.length, share / 10_000)).toBeLessThan(0.03);
		}
	});

	/** The share of the matches in which blue, with `lead` more players up, goes for it. */
	const goes = (aims: typeof aimsBaron, state: MatchState, lead = 2) =>
		seeds.filter((seed) =>
			aims({ ...state, context: { ...state.context, seed } }, "blue", lead, at),
		).length / seeds.length;
	/** The pros' takes a minute with the numbers of a won fight. */
	const aMinute = ([taken = 0, seconds = 1]: readonly number[]) =>
		(taken * 60) / seconds;

	it("with the rival's base open, hardly ever goes for a baron, whatever its margin (#1951)", () => {
		const shares = [1, 2, 3, 5].map((lead) => goes(aimsBaron, opened, lead));
		expect(new Set(shares).size).toBe(1);
		expect(shares[0]).toBeGreaterThan(0);
		// A window tries more than once a minute.
		expect(shares[0]).toBeLessThan(aMinute(siege.pits.baron));
		expect(first[1]?.every((share) => share / 10_000 > 0.3)).toBe(true);
	});

	it("goes for an elder nearly always with the base shut, and seldom with it open (#1951)", () => {
		const { elderOpen, elderShut } = siege.pits;
		const elder: typeof aimsBaron = (state, side, _, second) =>
			aimsElder(state, side, second);
		const [shut, open] = [closed, opened].map((state) => goes(elder, state));
		expect(gap(shut as number, aMinute(elderShut))).toBeLessThan(0.1);
		expect(gap(open as number, aMinute(elderOpen))).toBeLessThan(0.03);
	});

	it("each second of the minute draws its own answer, and always the same", () => {
		const start = gameSecond(28, 0);
		const answers = () =>
			Array.from({ length: 60 }, (_, second) =>
				aimsBaron(closed, "blue", 1, start + second),
			);
		const first = answers();
		expect(new Set(first)).toEqual(new Set([true, false]));
		expect(answers()).toEqual(first);
	});
});
