import { expect, test } from "vitest";
import { invades } from "./timeline-invades.ts";
import { emptyPlayers } from "./timeline-players.ts";
import type { GameDigest, Kill } from "./timelines.ts";

const game = (fields: Partial<GameDigest> = {}): GameDigest => ({
	end: 2000,
	winner: 100,
	deaths: [],
	kills: [],
	grubs: [],
	turrets: [],
	levels: Array.from({ length: 10 }, () => []),
	objectives: [],
	gold14: null,
	plates: [],
	gold5: [],
	goldEnd: null,
	players: emptyPlayers(),
	...fields,
});

/** Places in each side's jungle and off the jungles. */
const BLUE_JUNGLE = [3500, 7500] as const;
const RED_JUNGLE = [11000, 7500] as const;
const RIVER = [3000, 12000] as const;

const kill = (
	[second, victim, killer, assists]: [number, number, number, number[]],
	[x, y]: readonly [number, number],
): Kill => [second, victim, killer, assists, x, y, 0];

/** A game whose kills are `kills`, with their deaths. */
const withKills = (kills: Kill[], fields: Partial<GameDigest> = {}) =>
	game({
		kills,
		deaths: kills
			.map(([second, victim]): [number, number] => [second, victim])
			.sort((a, b) => a[0] - b[0]),
		...fields,
	});

/** Everyone reaches level 2 at 1:50. */
const levels = Array.from({ length: 10 }, () => [110]);

test("an invade is a lone kill in the victim's own jungle from 2:00 to 14:00, by minute, victim and killer (E5)", () => {
	const result = invades([
		withKills(
			[
				// Blue's jungler kills red's support in red's jungle at 3:10: an invade.
				kill([190, 10, 2, [3]], RED_JUNGLE),
				// Red's mid kills blue's jungler in blue's jungle at 13:59: an invade.
				kill([839, 2, 8, []], BLUE_JUNGLE),
				// In the killer's own jungle: not an invade.
				kill([400, 7, 1, []], BLUE_JUNGLE),
				// Off the jungles: not an invade.
				kill([500, 4, 9, []], RIVER),
				// Two deaths 15 s or less apart: a fight, not an invade.
				kill([600, 6, 2, []], RED_JUNGLE),
				kill([610, 9, 3, []], RED_JUNGLE),
				// From 14:00: not an invade.
				kill([900, 3, 7, []], BLUE_JUNGLE),
				// An execution (no killer) still counts, without a killer.
				kill([700, 1, 0, []], BLUE_JUNGLE),
			],
			{ levels },
		),
	]);
	expect(result.minutes).toEqual([0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1]);
	expect(result.victims).toEqual({
		top: 1,
		jungle: 1,
		mid: 0,
		bot: 0,
		support: 1,
	});
	expect(result.killers).toEqual({
		top: 0,
		jungle: 1,
		mid: 1,
		bot: 0,
		support: 0,
	});
});

test("the level-1 deaths count anywhere and in any moment, by the victim's role, with the games that had one (E5)", () => {
	const result = invades([
		withKills(
			[
				kill([70, 9, 3, []], RIVER),
				kill([75, 5, 8, [7]], RED_JUNGLE),
				// Level 2 from 1:50.
				kill([115, 4, 9, []], RIVER),
			],
			{ levels },
		),
		withKills([kill([300, 4, 9, []], RIVER)], { levels }),
	]);
	expect(result.level1).toEqual({
		victims: { top: 0, jungle: 0, mid: 0, bot: 1, support: 1 },
		games: 1,
	});
});

test("an invade at 1:59 is out and one at 2:00 is in, in its first minute (E5)", () => {
	const at = (second: number) =>
		invades([withKills([kill([second, 10, 2, []], RED_JUNGLE)], { levels })]);
	const before = at(119);
	expect(before.minutes.every((n) => n === 0)).toBe(true);
	expect(before.victims.support).toBe(0);
	const from = at(120);
	expect(from.minutes).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
	expect(from.victims.support).toBe(1);
	expect(from.killers.jungle).toBe(1);
});
