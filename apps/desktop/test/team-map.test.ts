import type { MapSnapshot } from "@rift-legends/contracts";
import { expect, test } from "vitest";
import { teamMap } from "../src/renderer/match/team-map";

const intact = {
	gold: 0,
	kills: 0,
	towers: { top: 0, mid: 0, bot: 0 },
	nexusTowers: 0,
	nexusRespawns: [],
	inhibitors: { top: null, mid: null, bot: null },
	dragons: 0,
	soul: false,
	grubs: 0,
	heralds: 0,
	barons: 0,
	elders: 0,
	buffs: { herald: null, baron: null, elder: null },
} satisfies MapSnapshot["blue"];

const standing = (towers: { standing: boolean }[]) =>
	towers.map((tower) => tower.standing);

test("an intact base has its eleven towers, three inhibitors and nexus standing", () => {
	const view = teamMap(intact, 0);
	expect(view.towers).toEqual({ standing: 11, total: 11 });
	expect(view.lanes.map((lane) => lane.lane)).toEqual(["top", "mid", "bot"]);
	for (const lane of view.lanes) {
		expect(lane.towers.map((tower) => tower.tier)).toEqual([
			"outer",
			"inner",
			"base",
		]);
		expect(standing(lane.towers)).toEqual([true, true, true]);
		expect(lane.inhibitor).toEqual({ standing: true, respawnIn: null });
	}
	expect(view.nexus).toEqual({
		standing: true,
		towers: [
			{ standing: true, respawnIn: null },
			{ standing: true, respawnIn: null },
		],
	});
	expect(view.objectives).toEqual({
		dragons: 0,
		soul: false,
		grubs: 0,
		heralds: 0,
		barons: 0,
		elders: 0,
	});
	expect(view.effects).toEqual([]);
});

test("towers fall from the outer one inwards and count with the nexus towers", () => {
	const view = teamMap(
		{ ...intact, towers: { top: 3, mid: 0, bot: 1 }, nexusTowers: 1 },
		0,
	);
	const [top, mid, bot] = view.lanes;
	expect(standing(top?.towers ?? [])).toEqual([false, false, false]);
	expect(standing(mid?.towers ?? [])).toEqual([true, true, true]);
	expect(standing(bot?.towers ?? [])).toEqual([false, true, true]);
	expect(view.towers).toEqual({ standing: 6, total: 11 });
});

test("each fallen nexus tower says how many seconds are left until it is back", () => {
	// The snapshot gives the second of the game each one is back, soonest first (#883).
	const view = teamMap(
		{ ...intact, nexusTowers: 2, nexusRespawns: [25 * 60 + 10, 26 * 60] },
		24 * 60,
	);
	expect(view.nexus.towers).toEqual([
		{ standing: false, respawnIn: 70 },
		{ standing: false, respawnIn: 120 },
	]);
	const one = teamMap({ ...intact, nexusTowers: 1, nexusRespawns: [100] }, 130);
	expect(one.nexus.towers).toEqual([
		{ standing: false, respawnIn: 0 },
		{ standing: true, respawnIn: null },
	]);
});

test("a destroyed inhibitor says how many seconds are left until it is back", () => {
	// The snapshot gives the second of the game it is back (#904).
	const view = teamMap(
		{ ...intact, inhibitors: { top: 7 * 60 - 1, mid: null, bot: null } },
		4 * 60 + 2,
	);
	expect(view.lanes[0]?.inhibitor).toEqual({ standing: false, respawnIn: 177 });
	expect(view.lanes[1]?.inhibitor).toEqual({ standing: true, respawnIn: null });
});

test("a destroyed inhibitor at its respawn second still shows zero, not a negative time", () => {
	const view = teamMap(
		{ ...intact, inhibitors: { top: 180, mid: null, bot: null } },
		200,
	);
	expect(view.lanes[0]?.inhibitor).toEqual({ standing: false, respawnIn: 0 });
});

test("the captured objectives and the soul come from the side's own map", () => {
	const view = teamMap(
		{
			...intact,
			dragons: 4,
			soul: true,
			grubs: 2,
			heralds: 1,
			barons: 2,
			elders: 1,
		},
		0,
	);
	expect(view.objectives).toEqual({
		dragons: 4,
		soul: true,
		grubs: 2,
		heralds: 1,
		barons: 2,
		elders: 1,
	});
});

test("active buffs list their remaining seconds; expired ones are left out", () => {
	const view = teamMap(
		{ ...intact, buffs: { herald: null, baron: 25, elder: 22 } },
		22 * 60 + 30,
	);
	expect(view.effects).toEqual([{ kind: "baron", remaining: 150 }]);
});

test("the loser's nexus is destroyed once the game is over", () => {
	expect(teamMap(intact, 0, "lost").nexus.standing).toBe(false);
	expect(teamMap(intact, 0, "won").nexus.standing).toBe(true);
});

test("once the game is over nothing counts down to a respawn (#1073)", () => {
	// The last snapshot is the map as the nexus falls: what is down stays down.
	const fallen = {
		...intact,
		towers: { top: 3, mid: 0, bot: 0 },
		nexusTowers: 2,
		nexusRespawns: [30 * 60 + 10, 31 * 60],
		inhibitors: { top: 32 * 60, mid: null, bot: null },
	};
	for (const result of ["won", "lost"] as const) {
		const view = teamMap(fallen, 29 * 60 + 40, result);
		expect(view.nexus.towers).toEqual([
			{ standing: false, respawnIn: null },
			{ standing: false, respawnIn: null },
		]);
		expect(view.lanes[0]?.inhibitor).toEqual({
			standing: false,
			respawnIn: null,
		});
	}
});
