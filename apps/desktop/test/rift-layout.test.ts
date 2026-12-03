import { expect, test } from "vitest";
import {
	mapPoint,
	PITS,
	STRUCTURES,
	type World,
} from "../src/renderer/match/rift-layout";

const sides = ["blue", "red"] as const;
const lanes = ["top", "mid", "bot"] as const;

/** Every structure of a side, from the lane towers to the nexus. */
const all = (side: (typeof sides)[number]): World[] => {
	const { lanes: byLane, nexusTowers, nexus } = STRUCTURES[side];
	return [
		...lanes.flatMap((lane) => [
			...byLane[lane].towers,
			byLane[lane].inhibitor,
		]),
		...nexusTowers,
		nexus,
	];
};

const distance = ([ax, ay]: World, [bx, by]: World) =>
	Math.hypot(ax - bx, ay - by);

test("every structure and pit lies on the minimap", () => {
	for (const world of [
		...all("blue"),
		...all("red"),
		PITS.baron,
		PITS.dragon,
	]) {
		const { left, top } = mapPoint(world);
		expect(left).toBeGreaterThan(0);
		expect(left).toBeLessThan(100);
		expect(top).toBeGreaterThan(0);
		expect(top).toBeLessThan(100);
	}
});

test("the map's bounds map to its corners, with y growing up in the world", () => {
	expect(mapPoint([-120, 14980])).toEqual({ left: 0, top: 0 });
	expect(mapPoint([14870, -120])).toEqual({ left: 100, top: 100 });
});

test("blue's base is bottom left and red's top right", () => {
	const blue = mapPoint(STRUCTURES.blue.nexus);
	const red = mapPoint(STRUCTURES.red.nexus);
	expect(blue.left).toBeLessThan(15);
	expect(blue.top).toBeGreaterThan(85);
	expect(red.left).toBeGreaterThan(85);
	expect(red.top).toBeLessThan(15);
});

test("top runs along the left and top edges, bot along the bottom and right", () => {
	for (const tower of STRUCTURES.blue.lanes.top.towers)
		expect(mapPoint(tower).left).toBeLessThan(12);
	for (const tower of STRUCTURES.blue.lanes.bot.towers)
		expect(mapPoint(tower).top).toBeGreaterThan(88);
	for (const tower of STRUCTURES.red.lanes.top.towers)
		expect(mapPoint(tower).top).toBeLessThan(12);
	for (const tower of STRUCTURES.red.lanes.bot.towers)
		expect(mapPoint(tower).left).toBeGreaterThan(88);
});

test("each lane runs from the outer tower in to the inhibitor", () => {
	for (const side of sides)
		for (const lane of lanes) {
			const { towers, inhibitor } = STRUCTURES[side].lanes[lane];
			const home = STRUCTURES[side].nexus;
			const steps = [...towers, inhibitor].map((spot) => distance(spot, home));
			expect(steps).toEqual([...steps].sort((a, b) => b - a));
		}
});

test("red's structures mirror blue's through the centre of the map", () => {
	// Top on one side faces bot on the other.
	const mirrorLane = { top: "bot", mid: "mid", bot: "top" } as const;
	const mirror = ([x, y]: World): World => [14750 - x, 14860 - y];
	for (const lane of lanes) {
		const blue = STRUCTURES.blue.lanes[lane];
		const red = STRUCTURES.red.lanes[mirrorLane[lane]];
		for (const [index, tower] of blue.towers.entries())
			expect(distance(mirror(tower), red.towers[index] ?? [0, 0])).toBeLessThan(
				250,
			);
		expect(distance(mirror(blue.inhibitor), red.inhibitor)).toBeLessThan(250);
	}
	expect(
		distance(mirror(STRUCTURES.blue.nexus), STRUCTURES.red.nexus),
	).toBeLessThan(250);
});

test("the baron pit is top left of the river and the dragon pit bottom right", () => {
	const baron = mapPoint(PITS.baron);
	const dragon = mapPoint(PITS.dragon);
	expect(baron.left).toBeLessThan(50);
	expect(baron.top).toBeLessThan(50);
	expect(dragon.left).toBeGreaterThan(50);
	expect(dragon.top).toBeGreaterThan(50);
});
