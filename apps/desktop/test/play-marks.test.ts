import { expect, test } from "vitest";
import {
	playOpacity,
	playsAt,
	ZONE_POINTS,
} from "../src/renderer/match/play-marks";
import { STRUCTURES } from "../src/renderer/match/rift-layout";

// Plan 45, V22 (#1401): each new play is marked where it happened, for a
// short while after its second.
const base = {
	type: "match.event",
	game: 1,
	kills: [],
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes: [],
} as const;
const at = (minute: number, second: number) => ({ minute, second });

test("a hunt, an invade and a roam are marked in their zone", () => {
	const facts = [
		{ ...base, ...at(15, 0), kind: "kill", side: "blue", zone: "lane-top" },
		{
			...base,
			...at(15, 5),
			kind: "invade",
			side: "red",
			zone: "jungle-blue-bot",
		},
		{
			...base,
			...at(15, 10),
			kind: "roam",
			side: "blue",
			zone: "lane-bot",
			roamer: "mid",
		},
	];
	expect(playsAt(facts as never, 14 * 60 + 20)).toEqual([
		{
			kind: "roam",
			side: "blue",
			at: 850,
			world: ZONE_POINTS["lane-bot"],
			plates: 0,
		},
		{
			kind: "invade",
			side: "red",
			at: 845,
			world: ZONE_POINTS["jungle-blue-bot"],
			plates: 0,
		},
		{
			kind: "kill",
			side: "blue",
			at: 840,
			world: ZONE_POINTS["lane-top"],
			plates: 0,
		},
	]);
});

test("a siege sits on the defender's tower and counts the plates it took", () => {
	const siege = {
		...base,
		...at(17, 12),
		kind: "siege",
		side: "red",
		zone: "lane-bot",
		tier: 1,
		plates: { blue: 0, red: 2 },
	};
	expect(playsAt([siege] as never, 16 * 60 + 12)).toEqual([
		{
			kind: "siege",
			side: "red",
			at: 972,
			world: STRUCTURES.blue.lanes.bot.towers[0],
			plates: 2,
		},
	]);
});

test("a dive sits on the tower of the side that did not start it, denied or not", () => {
	const dive = {
		...base,
		...at(9, 12),
		kind: "dive",
		side: "red",
		initiator: "red",
		zone: "lane-mid",
		tier: 2,
	};
	const denied = { ...dive, side: "blue" };
	const tower = STRUCTURES.blue.lanes.mid.towers[1];
	expect(playsAt([dive] as never, 8 * 60 + 12)).toMatchObject([
		{ kind: "dive", side: "red", world: tower },
	]);
	expect(playsAt([denied] as never, 8 * 60 + 12)).toMatchObject([
		{ kind: "diveDenied", side: "blue", world: tower },
	]);
});

test("a nexus-tower dive sits on the defender's first nexus tower", () => {
	const dive = {
		...base,
		...at(30, 0),
		kind: "dive",
		side: "blue",
		zone: "base-red",
		tier: 4,
	};
	expect(playsAt([dive] as never, 29 * 60)).toMatchObject([
		{ world: STRUCTURES.red.nexusTowers[0] },
	]);
});

test("a mark shows from its second for 30 seconds, never before", () => {
	const kill = {
		...base,
		...at(15, 0),
		kind: "kill",
		side: "blue",
		zone: "lane-mid",
	};
	const start = 14 * 60;
	expect(playsAt([kill] as never, start - 1)).toEqual([]);
	expect(playsAt([kill] as never, start)).toHaveLength(1);
	expect(playsAt([kill] as never, start + 29)).toHaveLength(1);
	expect(playsAt([kill] as never, start + 30)).toEqual([]);
});

test("one mark per spot: the newest", () => {
	const kill = {
		...base,
		...at(15, 0),
		kind: "kill",
		side: "blue",
		zone: "lane-mid",
	};
	const roam = { ...kill, ...at(15, 8), kind: "roam", side: "red" };
	expect(playsAt([roam, kill] as never, 14 * 60 + 10)).toMatchObject([
		{ kind: "roam", side: "red" },
	]);
});

test("other kinds and old logs without the new fields get no mark or a zone mark", () => {
	const old = [
		{ ...base, ...at(5, 0), kind: "gank", side: "blue", zone: "lane-top" },
		{ ...base, ...at(5, 0), kind: "dragon", side: "red", zone: "dragon-pit" },
		{ ...base, ...at(5, 0), kind: "fight", side: "red", zone: "lane-mid" },
	];
	expect(playsAt(old as never, 4 * 60 + 5)).toEqual([]);
	// A siege of an older log, with no tower or plates, sits in its lane.
	const siege = {
		...base,
		...at(5, 0),
		kind: "siege",
		side: "red",
		zone: "lane-top",
	};
	expect(playsAt([siege] as never, 4 * 60 + 5)).toEqual([
		{
			kind: "siege",
			side: "red",
			at: 240,
			world: ZONE_POINTS["lane-top"],
			plates: 0,
		},
	]);
});

test("a kill, a dive (denied or not) and an invade name the one who died; a siege or a roam do not", () => {
	const died = [{ killer: "oner", victim: "keria", assists: [] }];
	const facts = [
		{
			...base,
			...at(15, 0),
			kind: "kill",
			side: "blue",
			zone: "lane-top",
			kills: died,
		},
		{
			...base,
			...at(15, 0),
			kind: "invade",
			side: "blue",
			zone: "jungle-red-top",
			kills: died,
		},
		{
			...base,
			...at(15, 0),
			kind: "dive",
			side: "blue",
			zone: "lane-mid",
			tier: 1,
			kills: died,
		},
		{
			...base,
			...at(15, 0),
			kind: "dive",
			side: "red",
			initiator: "blue",
			zone: "lane-bot",
			tier: 1,
			kills: died,
		},
		{
			...base,
			...at(15, 0),
			kind: "roam",
			side: "blue",
			zone: "jungle-blue-top",
			kills: died,
		},
		{
			...base,
			...at(15, 0),
			kind: "siege",
			side: "blue",
			zone: "lane-bot",
			tier: 2,
			kills: died,
		},
	];
	expect(
		playsAt(facts as never, 14 * 60).map(({ kind, victim }) => [kind, victim]),
	).toEqual([
		["kill", "keria"],
		["invade", "keria"],
		["dive", "keria"],
		["diveDenied", "keria"],
		["roam", undefined],
		["siege", undefined],
	]);
});

test("a mark shows whole for 20 seconds, then fades out over the last 10", () => {
	expect(playOpacity(100, 100)).toBe(1);
	expect(playOpacity(100, 120)).toBe(1);
	expect(playOpacity(100, 125)).toBe(0.5);
	expect(playOpacity(100, 129)).toBeCloseTo(0.1);
	expect(playOpacity(100, 130)).toBe(0);
});
