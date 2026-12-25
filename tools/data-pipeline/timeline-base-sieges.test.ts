import { expect, test } from "vitest";
import { emptyDigest as game } from "./digest.fixtures.ts";
import {
	baronSieges,
	baseWithoutReach,
	nexusSieges,
	pitsAfterFight,
	stolenBarons,
} from "./timeline-base-sieges.ts";
import type { GameDigest } from "./timelines.ts";

// How the pros siege the base (#1951). A player of level 1 dead from 20:00
// is away for some seconds only, so each case kills late and looks near.

const none: [number, number][] = [
	[0, 0],
	[0, 0],
	[0, 0],
];

/** Blue opens red's top and mid before 20:00. */
const opened = (): GameDigest["turrets"] => [
	[1100, 200, "top", 2],
	[1150, 200, "mid", 2],
];

test("a base turret counts the seconds it stands exposed from 20:00 while its taker lacks the reach of a push, by the lanes open, up to that team's first inhibitor (#1848, #1951)", () => {
	const turrets: GameDigest["turrets"] = [
		// Blue opens red's top at 18:20, red's mid at 20:50.
		[1100, 200, "top", 2],
		[1250, 200, "mid", 2],
		// Red's top base turret falls with all of red up.
		[1300, 200, "top", 3],
	];
	const fell = game({ end: 1400, turrets });
	expect(baseWithoutReach([fell])).toEqual({
		turrets: [
			// Top alone from 20:00 to 20:50.
			[0, 1250 - 1200 + 1],
			// Top and mid until top falls, then mid alone, still with two open.
			[1, 2 * 50 + (1400 - 1 - 1300)],
			[0, 0],
		],
		followed: [0, 1],
	});
	// The baron's buff is reach, and nothing counts from the first inhibitor on.
	const buffed = baseWithoutReach([
		{
			...fell,
			objectives: [
				[1290, "baron", 100],
				[1310, "inhibitor", 100],
			],
		},
	]);
	expect(buffed.turrets).toEqual([
		[0, 51],
		[0, 2 * (1289 - 1250)],
		[0, 0],
	]);
	// The first inhibitor 15 s after a base turret follows it; at 16 s it does not.
	const followed = (at: number) =>
		baseWithoutReach([{ ...fell, objectives: [[at, "inhibitor", 100]] }])
			.followed;
	expect(followed(1315)).toEqual([1, 1]);
	expect(followed(1316)).toEqual([0, 1]);
});

test("the baron's buff is over 180 s after the baron fell, as in the simulation (#1848)", () => {
	const buffed = game({
		end: 1400,
		objectives: [[1100, "baron", 100]],
		// Blue opens red's top before 20:00; its base turret falls at 21:20.
		turrets: [
			[1100, 200, "top", 2],
			[1280, 200, "top", 3],
		],
	});
	// The buff covers 21:19 and no longer 21:20.
	expect(baseWithoutReach([buffed]).turrets).toEqual([
		[1, 1],
		...none.slice(1),
	]);
});

test("a first inhibitor with the baron's buff counts from 30 s after the baron, by the lanes open and apart with the numbers (#1951)", () => {
	const taken = (at: number, fields: Partial<GameDigest> = {}) =>
		baronSieges([
			game({
				end: 2000,
				turrets: opened(),
				objectives: [
					[1500, "baron", 100],
					[at, "inhibitor", 100],
				],
				...fields,
			}),
		]);
	// Taken 60 s after the baron with two lanes open.
	expect(taken(1560)).toEqual({
		even: [
			[0, 0],
			[1, 31],
			[0, 0],
		],
		numbers: none,
	});
	// Before the 30 s it counts nowhere, and neither do the seconds after it.
	expect(taken(1529)).toEqual({ even: none, numbers: none });
	// The buff ends 180 s after the baron.
	expect(taken(1700).even[1]).toEqual([0, 150]);
	// Three of red's dead a second before: blue has the numbers there.
	const numbers = taken(1560, {
		deaths: [
			[1558, 6],
			[1558, 7],
			[1558, 8],
		],
	});
	expect(numbers.even[1]).toEqual([0, 29]);
	expect(numbers.numbers[1]).toEqual([1, 2]);
});

const openBase: GameDigest["objectives"] = [[1500, "inhibitor", 100]];
const nexusTower = (at: number): GameDigest["turrets"][number] => [
	at,
	200,
	null as never,
	4,
];

test("a siege of the nexus starts with a nexus tower and none in the 60 s before, by the defenders up and the buff (#1951)", () => {
	const { starts } = nexusSieges([
		game({
			end: 1900,
			objectives: openBase,
			// The second tower is of the same siege; the third starts another.
			turrets: [nexusTower(1600), nexusTower(1660), nexusTower(1721)],
		}),
	]);
	// The base is open for the inhibitor's five minutes.
	expect(starts.alone).toEqual([
		[0, 0],
		[0, 0],
		[2, 300],
	]);
	expect(starts.buffed).toEqual(none);
	const buffed = nexusSieges([
		game({
			end: 1900,
			objectives: [[1540, "baron", 100], ...openBase],
			turrets: [nexusTower(1600)],
		}),
	]).starts;
	// The buff counts from 26:10 to 28:39.
	expect(buffed.buffed[2]).toEqual([1, 150]);
	expect(buffed.alone[2]).toEqual([0, 150]);
});

test("a siege of the nexus without the numbers ends the game or not after a fight won, after another or with none (#1951)", () => {
	const siege = (end: number, deaths: GameDigest["deaths"] = []) =>
		nexusSieges([
			game({ end, deaths, objectives: openBase, turrets: [nexusTower(1600)] }),
		]);
	const quiet = siege(1660);
	expect(quiet.fights.alone).toEqual([0, 1]);
	expect(quiet.quiet.alone).toEqual([1, 1]);
	// Over 60 s later the siege did not end it.
	expect(siege(1661).quiet.alone).toEqual([0, 1]);
	const won = siege(1650, [
		[1605, 6],
		[1610, 7],
		[1612, 1],
	]);
	expect(won.fights.alone).toEqual([1, 1]);
	expect(won.won.alone).toEqual([1, 1]);
	expect(won.quiet.alone).toEqual([0, 0]);
	// An even fight is not won; one 31 s later is another play.
	const even = siege(1650, [
		[1605, 6],
		[1612, 1],
	]);
	expect(even.fights.alone).toEqual([1, 1]);
	expect(even.won.alone).toEqual([0, 0]);
	const late = siege(1650, [
		[1631, 6],
		[1632, 7],
	]);
	expect(late.fights.alone).toEqual([0, 1]);
});

test("with the numbers, a siege of the nexus counts by whether they last 14 s more (#1951)", () => {
	const siege = (at: number) =>
		nexusSieges([
			game({
				end: 1660,
				deaths: [
					[1590, 6],
					[1590, 7],
					[1590, 8],
				],
				// Level 18: some 50 s away at 26:30.
				levels: Array.from({ length: 10 }, () =>
					Array.from({ length: 17 }, (_, i) => 60 * i),
				),
				objectives: openBase,
				turrets: [nexusTower(at)],
			}),
		]).numbers;
	expect(siege(1600)).toEqual({ long: [1, 1], short: [0, 0] });
	const back = [1600, 1610, 1620, 1630, 1640].find(
		(at) => siege(at).short[1] === 1,
	);
	expect(back).toBeDefined();
});

test("the pits after a fight count while its winner presses his numbers, the baron with the base open and the elder by it (#1951)", () => {
	const fight: GameDigest["deaths"] = [
		[1590, 6],
		[1592, 7],
	];
	const after = (
		objectives: GameDigest["objectives"],
		deaths: GameDigest["deaths"] = fight,
	) => pitsAfterFight([game({ end: 1700, deaths, objectives })]);
	const baron = after([...openBase, [1596, "baron", 100]]);
	expect(baron.baron).toEqual([1, 4]);
	// With the base shut the baron is not looked for here.
	expect(after([[1596, "baron", 100]]).baron).toEqual([0, 0]);
	// After a lone kill the winner of a fight presses nothing.
	expect(after([...openBase, [1596, "baron", 100]], [[1592, 7]]).baron).toEqual(
		[0, 0],
	);
	// The dragon after the fourth of a side is an elder, up 6 min after it.
	const soul = [900, 1000, 1100, 1200].map(
		(at): GameDigest["objectives"][number] => [at, "dragon", 100],
	);
	const elder = after([...soul, [1596, "dragon", 200]]);
	expect(elder.elderShut).toEqual([1, 4]);
	expect(elder.elderOpen).toEqual([0, 0]);
	expect(
		after([...soul, ...openBase, [1596, "dragon", 100]]).elderOpen,
	).toEqual([1, 4]);
});

test("a baron is stolen when the rival takes it while the winner of a fight presses his numbers, of those with the rival's jungler up since that fight (#1924)", () => {
	// Blue kills red's top and mid.
	const fight: GameDigest["deaths"] = [
		[1590, 6],
		[1592, 8],
	];
	const barons = (
		team: 100 | 200,
		deaths: GameDigest["deaths"] = fight,
		at = 1596,
	) =>
		stolenBarons([
			game({ end: 1700, deaths, objectives: [[at, "baron", team]] }),
		]);
	expect(barons(200)).toEqual([1, 1]);
	expect(barons(100)).toEqual([0, 1]);
	// Red's jungler fell in the fight, or right after it.
	expect(barons(200, [...fight, [1592, 7]])).toEqual([0, 0]);
	// He fell in it and is back: he comes from his base.
	expect(barons(200, [[1583, 7], ...fight], 1597)).toEqual([0, 0]);
	// Back before it ended, he can go.
	expect(barons(200, [[1560, 7], ...fight])).toEqual([1, 1]);
	// Nobody presses numbers after a lone kill.
	expect(barons(200, [[1592, 6]])).toEqual([0, 0]);
});
