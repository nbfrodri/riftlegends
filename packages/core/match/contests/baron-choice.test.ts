import type { Role, Side } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import timelines from "../../content/real/timelines.json";
import { min } from "../../math";
import { gap } from "../calibration/band-math";
import { fictionalMatchContent } from "../fixtures/content";
import { matchSetup } from "../fixtures/setup";
import { fellInhibitor } from "../map-state";
import { chanceWithin } from "../minute-chance";
import { gameSecond } from "../player-state";
import { createMatch, type MatchState } from "../state";
import { aimsBaron } from "./baron-choice";
import { baronChance } from "./objectives";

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
		const shares = (cells: readonly { bp: number }[]) =>
			cells.map(({ bp }) => bp);
		expect(baron.afterFight).toEqual({
			first: pro.afterFight.first.map(shares),
			later: pro.afterFight.later.map(shares),
			open: shares(pro.afterFight.open),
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

	// The pro chance leaves out the seconds in which the winner of the last
	// fight has more players up, for 60 s at most: so does this one.
	it("while the winner of the last fight has more players up, for 60 s at most, it is not contested without a fight", () => {
		const died = gameSecond(28, 0);
		const chance = rules.plays.baron.first[1];
		type Death = readonly [Side, Role, number, number];
		const after = (fallen: readonly Death[], at: number) => {
			const state = minute(28);
			const players = {
				blue: { ...state.blue.players },
				red: { ...state.red.players },
			};
			for (const [side, role, diedAt, respawnAt] of fallen)
				players[side][role] = { ...players[side][role], diedAt, respawnAt };
			return baronChance(
				{
					...state,
					blue: { ...state.blue, players: players.blue },
					red: { ...state.red, players: players.red },
				},
				at,
			);
		};
		const one: Death = ["red", "top", died, died + 40];
		// No window needs to be open: the winner may have failed or declined.
		expect(after([one], died + 39)).toBe(0);
		expect(after([one], died + 40)).toBe(chance);
		// Before the fight, and an even trade.
		expect(after([one], died)).toBe(chance);
		const even: Death = ["blue", "mid", died + 15, died + 60];
		expect(after([one, even], died + 20)).toBe(chance);
		// 16 s later it is another fight, won by red: level until red's is back.
		const later: Death = ["blue", "mid", died + 16, died + 70];
		expect(after([one, later], died + 20)).toBe(chance);
		expect(after([one, later], died + 41)).toBe(0);
		// A long death: 60 s after the fight the baron counts again.
		const long: Death = ["red", "top", died, died + 90];
		expect(after([long], died + 60)).toBe(0);
		expect(after([long], died + 61)).toBe(chance);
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
	const { first, later, open } = rules.plays.baron.afterFight;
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
		["any, with the rival's base open", opened, open],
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
