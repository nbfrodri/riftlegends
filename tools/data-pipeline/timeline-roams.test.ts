import { expect, test } from "vitest";
import { emptyPlayers } from "./timeline-players.ts";
import { roamerKindsOf, roams } from "./timeline-roams.ts";
import type { GameDigest, Kill } from "./timelines.ts";

const game = (kills: Kill[]): GameDigest => ({
	end: 2000,
	winner: 100,
	deaths: kills
		.map(([second, victim]): [number, number] => [second, victim])
		.sort((a, b) => a[0] - b[0]),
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

/** Places in each lane and off them. */
const TOP = [1000, 8000] as const;
const MID = [7400, 7400] as const;
const BOT = [8000, 1000] as const;
const JUNGLE = [3500, 7500] as const;

const kill = (
	[second, victim, killer, assists]: [number, number, number, number[]],
	[x, y]: readonly [number, number],
): Kill => [second, victim, killer, assists, x, y, 0];

// Participants 1-5 are blue's top, jungle, mid, bot and support; 6-10 red's.
test("roams are the kills before 14:00 in another lane with the roamer and without the jungler, by play and lane (E6)", () => {
	const result = roams([
		game([
			// Blue's mid kills red's top in top at 5:00, alone: a roam play in top.
			kill([300, 6, 3, []], TOP),
			// Blue's bot kills red's bot in bot at 6:00 (a situation); blue's mid
			// comes and kills red's support 5 s later: one roam play in bot, with
			// its victim in a moment of two deaths.
			kill([360, 9, 4, [5]], BOT),
			kill([365, 10, 3, [4]], BOT),
			// Red's support helps its mid kill blue's mid at 8:00: a roam play in mid.
			kill([480, 3, 8, [10]], MID),
			// With blue's jungler: a gank, not a roam play nor a situation.
			kill([600, 6, 2, [3]], TOP),
			// Red's top kills blue's top in top at 9:00: a situation in top.
			kill([540, 1, 6, []], TOP),
			// Before 2:00 and from 14:00: neither.
			kill([100, 9, 3, []], BOT),
			kill([900, 6, 3, []], TOP),
			// Off the lanes: neither.
			kill([700, 2, 8, []], JUNGLE),
		]),
	]);
	expect(result.plays).toEqual([1, 1, 1]);
	expect(result.situations).toEqual([1, 0, 1]);
	// The top play had the mid; the support roams top only without him.
	expect(result.roamers).toEqual([1, 0]);
	expect(result.killers).toEqual({
		top: 0,
		jungle: 0,
		mid: 3,
		bot: 0,
		support: 0,
	});
	// Only the roam kills in moments of two or more deaths.
	expect(result.victims["lane-bot"]).toEqual({
		top: 0,
		jungle: 0,
		mid: 0,
		bot: 0,
		support: 1,
	});
	expect(result.victims["lane-top"].top).toBe(0);
});

// Blue's mage mid roams into top once a game; red's tank mid never does. Red's
// tank support roams into mid once a game; blue's enchanter support never does.
const kindGame = game([
	kill([300, 6, 3, []], TOP),
	kill([480, 3, 8, [10]], MID),
]);
const kindsOf = {
	100: { mid: "mage", support: "enchanter" },
	200: { mid: "tank", support: "tank" },
} as const;

test("each roamer kind roams by the pros' rate of its team-games over the role's, per 100 (E6)", () => {
	const result = roams(
		[...Array.from({ length: 100 }, () => kindGame), kindGame],
		// The last game has no picks: it counts for the lanes, not by kind.
		[...Array.from({ length: 100 }, () => kindsOf), undefined],
	);
	expect(result.plays).toEqual([101, 101, 0]);
	// In CHAMPION_KINDS order: enchanter, tank, carry, engage, mage, assassin.
	// A kind with no team-games keeps the role's rate.
	expect(result.kinds).toEqual({
		mid: [100, 0, 100, 100, 200, 100],
		support: [0, 200, 100, 100, 100, 100],
	});
});

test("a roamer kind with fewer than 100 team-games keeps the role's rate (E6)", () => {
	const result = roams(
		Array.from({ length: 99 }, () => kindGame),
		Array.from({ length: 99 }, () => kindsOf),
	);
	expect(result.kinds).toEqual({
		mid: [100, 100, 100, 100, 100, 100],
		support: [100, 100, 100, 100, 100, 100],
	});
});

test("the roamer kinds come from each timeline game's picks in the league snapshots (E6)", () => {
	const champion = (damage: "magic" | "utility", archetypes: string[]) => ({
		damage,
		archetypes,
		kit: [],
	});
	const champions = new Map([
		["Ahri", champion("magic", ["burst"])],
		["Sion", champion("magic", ["tank"])],
		["Lulu", champion("utility", ["enchanter"])],
	]);
	const line = (team: string, role: string, name: string) => ({
		team,
		role,
		champion: name,
	});
	const snapshots = [
		{
			games: [
				{
					id: "G1",
					teams: [
						{ id: "A", side: "red" },
						{ id: "B", side: "blue" },
					],
					lines: [
						line("B", "mid", "Ahri"),
						line("B", "support", "Lulu"),
						line("A", "mid", "Sion"),
						line("A", "support", "Unknown"),
					],
				},
			],
		},
	] as const;
	const digest = kindGame;
	expect(
		roamerKindsOf(
			[
				{ id: "G1", digest },
				{ id: "G2", digest },
			],
			snapshots as never,
			champions as never,
		),
	).toEqual([
		{
			100: { mid: "mage", support: "enchanter" },
			200: { mid: "tank", support: null },
		},
		undefined,
	]);
});
