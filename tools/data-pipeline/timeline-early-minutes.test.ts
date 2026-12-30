import { expect, test } from "vitest";
import { earlyMinutes } from "./timeline-early-minutes.ts";
import { emptyPlayers } from "./timeline-players.ts";
import type { GameDigest, Kill } from "./timelines.ts";

const game = (kills: Kill[]): GameDigest => ({
	end: 2000,
	winner: 100,
	deaths: kills.map(([second, victim]): [number, number] => [second, victim]),
	kills,
	grubs: [],
	turrets: [],
	levels: Array.from({ length: 10 }, () => []),
	objectives: [],
	gold14: null,
	plates: [],
	gold5: [],
	goldEnd: null,
	players: emptyPlayers(),
});

const TOP = [1000, 8000] as const;
const JUNGLE = [3500, 7500] as const;

const kill = (
	[second, victim, killer, assists]: [number, number, number, number[]],
	[x, y]: readonly [number, number],
): Kill => [second, victim, killer, assists, x, y, 0];

/** Twelve minutes from 2:00, with a play in each of `minutes` of the clock. */
const at = (...minutes: number[]) =>
	Array.from(
		{ length: 12 },
		(_, i) => minutes.filter((m) => m === i + 2).length,
	);

// Participants 1-5 are blue's top, jungle, mid, bot and support; 6-10 red's.
test("the deaths, ganks, skirmishes and lane kills by the minute they start in, from 2:00 to 14:00 (#1301)", () => {
	expect(
		earlyMinutes([
			game([
				// 1:59: a lane kill too early.
				kill([119, 6, 1, []], TOP),
				// 2:00: a lane kill.
				kill([120, 6, 1, []], TOP),
				// 4:58 to 5:08: a gank with two deaths, one moment of minute 4.
				kill([298, 6, 2, []], TOP),
				kill([308, 1, 7, []], TOP),
				// 7:10: a skirmish off the lanes.
				kill([430, 6, 1, [3]], JUNGLE),
				kill([435, 1, 8, []], JUNGLE),
				// 9:00: a lone death off the lanes is neither.
				kill([540, 8, 1, [3]], JUNGLE),
				// 13:59: a gank; 14:00: too late for all three.
				kill([839, 6, 2, []], TOP),
				kill([1000, 6, 1, []], TOP),
			]),
			game([kill([150, 1, 6, []], TOP)]),
		]),
	).toEqual({
		deaths: at(2, 2, 4, 5, 7, 7, 9, 13),
		ganks: at(4, 13),
		skirmishes: at(7),
		laneKills: at(2, 2),
	});
});
