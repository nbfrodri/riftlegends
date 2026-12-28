import type { MatchEvent, Role, Side } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import pros from "../../content/real/pro-barons.json";
import siege from "../../content/real/pro-base.json";
import { SCALE } from "../../math";
import { lazy } from "../../test/lazy";
import { gap } from "../calibration/band-math";
import { withChoices } from "../choices";
import { matchSetup } from "../fixtures/setup";
import { fellInhibitor } from "../map-state";
import { chanceWithin } from "../minute-chance";
import { gameSecond } from "../player-state";
import { createMatch, type MatchState } from "../state";
import { aimsBaron, aimsElder, FIGHT_GOT, RATE_GOT } from "./baron-choice";
import { baronChance, elderChance } from "./objectives";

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
	const last = [...deaths].sort((a, b) => a[2] - b[2]);
	// One by one, as they are told: each may be a choice of the baron.
	if (last.length > 1 && !over.choices) {
		const before = last.slice(0, -1);
		const { choices } = fallen(before, over);
		return fallen(deaths, { ...over, choices });
	}
	const players = {
		blue: { ...state.blue.players },
		red: { ...state.red.players },
	};
	for (const [side, role, diedAt, respawnAt] of deaths)
		players[side][role] = { ...players[side][role], diedAt, respawnAt };
	const dead = {
		...state,
		blue: { ...state.blue, players: players.blue },
		red: { ...state.red, players: players.red },
	};
	const at = last.at(-1)?.[2] ?? 0;
	const told = { minute: 1, second: at, kills: [{}] } as unknown as MatchEvent;
	return withChoices(dead, [told]);
};

describe("how often a baron is taken without a won fight (#1254)", () => {
	const chance = (at: number, taken = 0) =>
		baronChance(minute(at, taken), gameSecond(at, 0));

	it("O19 · with nobody picked off, at the pros' rate of each span over what the simulation gets of a draw, the first apart from the rest (#2005)", () => {
		// Minute 21 starts at 20:00: one minute in each span.
		const spans = { first: [21, 22, 25, 26, 31], later: [28, 31] };
		for (const [order, taken] of [
			["first", 0],
			["later", 1],
		] as const) {
			const rates = pros.quiet[order].map((span) => span.perMinuteBp);
			const measured = spans[order].map((at) => chance(at, taken));
			expect(rates).toHaveLength(measured.length);
			for (const [i, rate] of rates.entries())
				expect(
					gap(measured[i] as number, (rate * SCALE) / RATE_GOT[order]),
					`${order} ${i}`,
				).toBeLessThanOrEqual(1);
		}
	});

	it("each span holds until the next one starts", () => {
		// Minute 22 is the one from 21:00.
		expect(chance(24)).toBe(chance(22));
		expect(chance(30)).toBe(chance(26));
		expect(chance(45)).toBe(chance(31));
		expect(chance(30, 1)).toBe(chance(26, 1));
	});

	describe("in the 60 s after a won fight or a lone kill", () => {
		const died = gameSecond(28, 0);
		const usual = baronChance(minute(28), died);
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
				["blue", "mid", died - 41, died + 60],
				["blue", "bot", died - 41, died + 60],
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

		it("nor does anybody after a lone kill, whose side has chosen: gone, level again or not (#2073)", () => {
			for (const after of [1, 39, 40, 60])
				expect(baronChance(fallen([one]), died + after)).toBe(0);
			expect(baronChance(fallen([one]), died)).toBe(usual);
			expect(baronChance(fallen([one]), died + 61)).toBe(usual);
			// An even trade is nobody's.
			const even: Death = ["blue", "mid", died + 15, died + 60];
			expect(baronChance(fallen([one, even]), died + 20)).toBe(usual);
			// 16 s later it is another kill, red's, that leaves them level: they
			// have nothing to choose, and the minute is still of the first one.
			const later: Death = ["blue", "mid", died + 16, died + 70];
			for (const after of [16, 20, 60])
				expect(baronChance(fallen([one, later]), died + after)).toBe(0);
			expect(baronChance(fallen([one, later]), died + 61)).toBe(usual);
		});

		it("one from before the baron was up is no choice of it (#2073)", () => {
			const { objectives } = created();
			const up = { objectives: { ...objectives, baron: died + 5 } };
			const other = { ...minute(28), ...up };
			for (const deaths of [[one], [one, ["red", "mid", died, died + 40]]])
				expect(baronChance(fallen(deaths as Death[], up), died + 20)).toBe(
					baronChance(other, died + 20),
				);
		});

		it("the side that goes for the baron after one keeps nobody from the elder", () => {
			const window = {
				side: "blue" as const,
				at: died + 30,
				until: died + 30,
				lead: 1,
				started: true,
				pit: true,
				picked: true,
			};
			const any = elderChance(minute(28), died + 20);
			expect(elderChance(fallen([one], { window }), died + 20)).toBe(any);
			const { picked: _, ...fight } = window;
			expect(elderChance(fallen([one], { window: fight }), died + 20)).toBe(0);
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
		"takes it more often the more players it left up, for %s, and tries it more than the pros take it: a try is not a take (#2005)",
		(_, over, cells) => {
			const shares = [1, 2, 3, 4].map((lead) =>
				goes(aimsBaron, won(lead, over)),
			);
			const [one = 0, two = 0, three = 0, four = 0] = shares;
			// The more it left up, the more of its tries end in a baron.
			const [first = 0, second = 0, third = 0] = [one, two, three].map(
				(share, i) => (share * (FIGHT_GOT[i] ?? 0)) / SCALE,
			);
			expect(first).toBeLessThan(second);
			expect(second).toBeLessThan(third);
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
