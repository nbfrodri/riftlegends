import { expect, test } from "vitest";
import {
	markOffset,
	markSeconds,
	playsAt as marksOf,
	playOpacity,
	ZONE_POINTS,
} from "../src/renderer/match/play-marks";
import { gameSecondsPerSample } from "../src/renderer/match/playback";
import { mapPoint, STRUCTURES } from "../src/renderer/match/rift-layout";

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
const SIDES: ReadonlyMap<string, "blue" | "red"> = new Map([
	["zeus", "blue"],
	["oner", "blue"],
	["keria", "red"],
	["ruler", "red"],
]);
const playsAt = (
	facts: Parameters<typeof marksOf>[0],
	second: number,
	seconds = 30,
) => marksOf(facts, second, { sideOf: (id) => SIDES.get(id), seconds });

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
	expect(playsAt(facts as never, 14 * 60 + 20)).toMatchObject([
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

test("who falls defending the nexus is no hunt: the mark is another (#2073)", () => {
	const kill = {
		...base,
		...at(32, 0),
		kind: "kill",
		side: "blue",
		zone: "base-red",
		kills: [{ killer: "zeus", victim: "keria", assists: [] }],
		causes: [{ key: "nexusDefence", points: 0 }],
	};
	expect(playsAt([kill] as never, 31 * 60)).toMatchObject([
		{ kind: "nexusDefence", side: "blue", victim: "keria" },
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
	expect(playsAt([siege] as never, 16 * 60 + 12)).toMatchObject([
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
		...at(17, 0),
		kind: "siege",
		side: "red",
		zone: "lane-top",
	};
	expect(playsAt([siege] as never, 16 * 60 + 5)).toMatchObject([
		{
			kind: "siege",
			side: "red",
			at: 960,
			world: ZONE_POINTS["lane-top"],
			plates: 0,
		},
	]);
});

test("plates taken before 15:00 are marked as plates, not as a siege (#2028)", () => {
	const plates = (minute: number) => ({
		...base,
		...at(minute, 0),
		kind: "siege",
		side: "blue",
		zone: "lane-top",
		tier: 1,
		plates: { blue: 1, red: 0 },
	});
	const kindAt = (minute: number) =>
		playsAt([plates(minute)] as never, (minute - 1) * 60)[0];
	expect(kindAt(15)).toMatchObject({
		kind: "plates",
		side: "blue",
		world: STRUCTURES.red.lanes.top.towers[0],
		plates: 1,
	});
	expect(kindAt(16)?.kind).toBe("siege");
});

test("a kill, a dive (denied or not) and an invade name the one who died; a siege or a roam do not", () => {
	const died = [{ killer: "oner", victim: "keria", assists: [] }];
	const facts = [
		{
			...base,
			...at(17, 0),
			kind: "kill",
			side: "blue",
			zone: "lane-top",
			kills: died,
		},
		{
			...base,
			...at(17, 0),
			kind: "invade",
			side: "blue",
			zone: "jungle-red-top",
			kills: died,
		},
		{
			...base,
			...at(17, 0),
			kind: "dive",
			side: "blue",
			zone: "lane-mid",
			tier: 1,
			kills: died,
		},
		{
			...base,
			...at(17, 0),
			kind: "dive",
			side: "red",
			initiator: "blue",
			zone: "lane-bot",
			tier: 1,
			kills: [{ killer: "ruler", victim: "zeus", assists: [] }],
		},
		{
			...base,
			...at(17, 0),
			kind: "roam",
			side: "blue",
			zone: "jungle-blue-top",
			kills: died,
		},
		{
			...base,
			...at(17, 0),
			kind: "siege",
			side: "blue",
			zone: "lane-bot",
			tier: 2,
			kills: died,
		},
	];
	expect(
		playsAt(facts as never, 16 * 60).map(({ kind, victim }) => [kind, victim]),
	).toEqual([
		["kill", "keria"],
		["invade", "keria"],
		["dive", "keria"],
		["diveDenied", "zeus"],
		["roam", undefined],
		["siege", undefined],
	]);
});

test("a mark shows whole until its last 10 seconds, then fades out", () => {
	expect(
		playsAt(
			[
				{ ...base, ...at(2, 40), kind: "kill", side: "blue", zone: "lane-top" },
			] as never,
			100,
		),
	).toMatchObject([{ at: 100, until: 130 }]);
	expect(playOpacity(130, 100)).toBe(1);
	expect(playOpacity(130, 120)).toBe(1);
	expect(playOpacity(130, 125)).toBe(0.5);
	expect(playOpacity(130, 129)).toBeCloseTo(0.1);
	expect(playOpacity(130, 130)).toBe(0);
});

// #1401 review: the clock moves in samples, 48 game seconds apart at ×16, so a
// mark must last longer than a sample to be seen whole at least once.
test("a mark lives 30 seconds, or two samples at speeds where that is longer", () => {
	expect(gameSecondsPerSample("1")).toBe(3);
	expect(gameSecondsPerSample("16")).toBe(48);
	expect(markSeconds("0.25")).toBe(30);
	expect(markSeconds("1")).toBe(30);
	expect(markSeconds("4")).toBe(30);
	expect(markSeconds("16")).toBe(96);
});

test.each(["0.25", "0.5", "1", "4", "16"] as const)(
	"at ×%s every play is seen whole in some sample",
	(speed) => {
		const step = gameSecondsPerSample(speed);
		const samples = Array.from({ length: 20 }, (_, k) => k * step);
		const unseen = Array.from(
			{ length: 5 * step },
			(_, second) => second,
		).filter((second) => {
			const play = {
				...base,
				...at(Math.floor(second / 60) + 1, second % 60),
				kind: "roam",
				side: "blue",
				zone: "lane-top",
			};
			return !samples.some((sample) =>
				playsAt([play] as never, sample, markSeconds(speed)).some(
					(mark) => playOpacity(mark.until, sample) === 1,
				),
			);
		});
		expect(unseen).toEqual([]);
	},
);

test("in a traded play the portrait is the first of the losing side to die", () => {
	const dive = {
		...base,
		...at(15, 0),
		kind: "dive",
		side: "blue",
		zone: "lane-mid",
		tier: 1,
		kills: [
			{ killer: "ruler", victim: "zeus", assists: [] },
			{ killer: "oner", victim: "keria", assists: [] },
		],
	};
	expect(playsAt([dive] as never, 14 * 60)).toMatchObject([
		{ victim: "keria" },
	]);
	const onlyWinners = { ...dive, kills: dive.kills.slice(0, 1) };
	expect(playsAt([onlyWinners] as never, 14 * 60)[0]?.victim).toBeUndefined();
	const unknown = {
		...dive,
		kills: [{ killer: "x", victim: "stranger", assists: [] }],
	};
	expect(playsAt([unknown] as never, 14 * 60)[0]?.victim).toBeUndefined();
});

// #1401: where each mark sits beside its spot, in em of the map's text, x to
// the right and y down. Checked over the real minimap: by default it goes
// towards the map centre; where that falls on a wall, along the lane or the
// path instead. Every spot below keeps its mark off the walls.
const siegeAt = (side: "blue" | "red", zone: string, tier: number) => ({
	...base,
	...at(10, 0),
	kind: "siege",
	side: side === "blue" ? "red" : "blue",
	zone,
	tier,
});
const zoneAt = (zone: string) => ({
	...base,
	...at(10, 0),
	kind: "kill",
	side: "blue",
	zone,
});
const offsetOf = (fact: object) => playsAt([fact] as never, 9 * 60)[0]?.offset;

test.each([
	["blue", "lane-top", 1, [0, 2.2]],
	["blue", "lane-top", 2, [0, -2.2]],
	["blue", "lane-top", 3, [1.66, -1.66]],
	["blue", "lane-mid", 1, [1.66, -1.66]],
	["blue", "lane-mid", 2, [1.66, -1.66]],
	["blue", "lane-mid", 3, [1.66, -1.66]],
	["blue", "lane-bot", 1, [-2.2, 0]],
	["blue", "lane-bot", 2, [-2.2, 0]],
	["blue", "lane-bot", 3, [1.66, -1.66]],
	["blue", "base-blue", 4, [1.66, -1.66]],
	["red", "lane-top", 1, [2.2, 0]],
	["red", "lane-top", 2, [2.2, 0]],
	["red", "lane-top", 3, [0, 2.2]],
	["red", "lane-mid", 1, [-1.66, 1.66]],
	["red", "lane-mid", 2, [-1.66, 1.66]],
	["red", "lane-mid", 3, [-1.66, 1.66]],
	["red", "lane-bot", 1, [0, -2.2]],
	["red", "lane-bot", 2, [0, 2.2]],
	["red", "lane-bot", 3, [-1.66, 1.66]],
	["red", "base-red", 4, [-1.66, 1.66]],
] as const)(
	"the mark at %s's %s tower %i sits at %j",
	(side, zone, tier, offset) => {
		expect(offsetOf(siegeAt(side, zone, tier))).toEqual(offset);
	},
);

test.each([
	["lane-top", [1700, 13200], [1.66, 1.66]],
	["lane-mid", [7400, 7450], [-1.66, -1.66]],
	["lane-bot", [13100, 1800], [-1.66, -1.66]],
	["jungle-blue-top", [3800, 7900], [2.2, 0]],
	["jungle-blue-bot", [7700, 3900], [-1.66, -1.66]],
	["jungle-red-top", [7100, 10900], [1.66, 1.66]],
	["jungle-red-bot", [10900, 6900], [-2.2, 0]],
	["dragon-pit", [9866, 4414], [0, -2.5]],
	["baron-pit", [5007, 10471], [0, 2.5]],
	["base-blue", [1440, 1550], [2.2, 0]],
	["base-red", [13380, 13370], [0, 2.2]],
] as const)(
	"a play in %s is drawn at %j, its mark at %j",
	(zone, world, offset) => {
		expect(ZONE_POINTS[zone]).toEqual(world);
		expect(offsetOf(zoneAt(zone))).toEqual(offset);
	},
);

test("by default a mark goes towards the centre of the map", () => {
	expect(markOffset([1000, 14000])).toEqual([1.66, 1.66]);
	expect(markOffset([14000, 1000])).toEqual([-1.66, -1.66]);
});

// #1401: at 1280×720 the map is about 400 px wide and its text 12 px, so an
// em is 3 % of the map. No two marks of different spots may cover each other.
const EM = 3;
const DISC = 2.2 * EM;
const everySpot = [
	...Object.keys(ZONE_POINTS).map((zone) => [zone, zoneAt(zone)] as const),
	...(["blue", "red"] as const).flatMap((side) => [
		...(["lane-top", "lane-mid", "lane-bot"] as const).flatMap((zone) =>
			[1, 2, 3].map(
				(tier) =>
					[`${side} ${zone} ${tier}`, siegeAt(side, zone, tier)] as const,
			),
		),
		[`${side} nexus tower`, siegeAt(side, `base-${side}`, 4)] as const,
	]),
];

test("the marks of the 31 spots never cover each other", () => {
	const centres = everySpot.map(([name, fact]) => {
		const [mark] = playsAt([fact] as never, 9 * 60);
		if (!mark) throw new Error(`no mark for ${name}`);
		const { left, top } = mapPoint(mark.world);
		return {
			name,
			x: left + mark.offset[0] * EM,
			y: top + mark.offset[1] * EM,
		};
	});
	expect(centres).toHaveLength(31);
	const overlapping = centres.flatMap((a, i) =>
		centres
			.slice(i + 1)
			.filter((b) => Math.hypot(a.x - b.x, a.y - b.y) < DISC)
			.map((b) => `${a.name} / ${b.name}`),
	);
	expect(overlapping).toEqual([]);
});
