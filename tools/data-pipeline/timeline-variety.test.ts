import { expect, test } from "vitest";
import { playsAggregate, varietyAggregate } from "./timeline-variety.ts";
import type { GameDigest, Kill } from "./timelines.ts";

const ROLES = ["top", "jungle", "mid", "bot", "support"] as const;
type Role = (typeof ROLES)[number];

/**
 * The 16 counts of `killer`'s sets of assistants, from the sets named by
 * their roles: bit `i` of the index is the `i`-th of the other four roles.
 */
function setsOf(killer: Role, named: Record<string, number> = {}) {
	const others = ROLES.filter((role) => role !== killer);
	const counts = Array.from({ length: 16 }, () => 0);
	for (const [key, n] of Object.entries(named)) {
		const helped = key === "none" ? [] : key.split("+");
		const index = others.reduce(
			(mask, role, bit) => (helped.includes(role) ? mask + 2 ** bit : mask),
			0,
		);
		counts[index] = (counts[index] ?? 0) + n;
	}
	return counts;
}

/** Every killer's sets, with `named` for some of them. */
const sets = (named: Partial<Record<Role, Record<string, number>>> = {}) =>
	Object.fromEntries(ROLES.map((role) => [role, setsOf(role, named[role])]));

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
	...fields,
});

/** Everybody levels up at second 1, so no death is at level 1 unless asked. */
const levelled = Array.from({ length: 10 }, () => [1]);

/** A game whose deaths are these kills: `[second, victim, killer, assists, x, y, turret]`. */
const withKills = (kills: Kill[], fields: Partial<GameDigest> = {}) =>
	game({
		levels: levelled,
		deaths: kills.map(([second, victim]) => [second, victim]),
		kills,
		...fields,
	});

// Points of the map (see timeline-zones.test.ts).
const botLane = [13702, 4787] as const;
const topLane = [981, 9000] as const;
const midLane = [7400, 7400] as const;
const redJungleTop = [7000, 11000] as const;
const blueJungleBot = [7800, 3500] as const;
const river = [6500, 8300] as const;

test("K62 and K63: kill moments, before 14:00 and from 14:00, and those with a single death", () => {
	const games = [
		withKills([
			// One moment of two deaths at 5:00, a lone death at 10:00 and two picks after 14:00.
			[300, 1, 6, [], ...midLane, 0],
			[310, 6, 1, [], ...midLane, 0],
			[600, 2, 7, [], ...redJungleTop, 0],
			[900, 1, 8, [7, 10], ...topLane, 0],
			[1200, 9, 3, [2], ...river, 0],
		]),
		withKills([[1300, 4, 7, [], ...botLane, 0]]),
	];
	const { moments, single } = varietyAggregate(games);
	expect(moments.all).toEqual({
		games: 2,
		per100: 250,
		p10: 1,
		p50: 1,
		p90: 4,
	});
	expect(moments.before14).toEqual({
		games: 2,
		per100: 100,
		p10: 0,
		p50: 0,
		p90: 2,
	});
	expect(single.before14.per100).toBe(50);
	expect(single.from14.per100).toBe(150);
	expect(single.from14Roles).toEqual({
		top: 1,
		jungle: 0,
		mid: 0,
		bot: 2,
		support: 0,
	});
	// The killers of the picks: red's mid (8) and jungler (7), blue's mid (3).
	expect(playsAggregate(games).killers.hunt).toEqual({
		top: 0,
		jungle: 1,
		mid: 2,
		bot: 0,
		support: 0,
	});
	// Who assisted together, by the killer's role: red's mid (8) with his
	// jungler and support, blue's mid (3) with his jungler, red's jungler (7) alone.
	expect(playsAggregate(games).assistSets.hunt).toEqual(
		sets({
			jungle: { none: 1 },
			mid: { "jungle+support": 1, jungle: 1 },
		}),
	);
	// Zones from the victim's side: a red ADC dies in the river, blue's top and ADC in their lanes.
	expect(single.from14Zones).toEqual({
		"lane-top": 1,
		"lane-mid": 0,
		"lane-bot": 1,
		"own-jungle": 0,
		"enemy-jungle": 0,
		river: 1,
		pit: 0,
		base: 0,
	});
});

test("K65: a gank kill is a laner killed in a lane before 14:00 with the other jungler as killer or assistant", () => {
	const games = [
		withKills([
			// Red's jungler (7) assists on blue's ADC in the bot lane: a gank.
			[400, 4, 9, [7], ...botLane, 0],
			// Blue's jungler (2) kills red's top in the top lane: a gank.
			[500, 6, 2, [1], ...topLane, 0],
			// No jungler: a lane kill.
			[520, 3, 8, [], ...midLane, 0],
			// The victim is the jungler: not a gank.
			[540, 7, 2, [], ...topLane, 0],
			// In the jungle: not a gank.
			[560, 1, 7, [], ...blueJungleBot, 0],
			// At 14:00 sharp: not a gank.
			[840, 4, 7, [], ...botLane, 0],
		]),
	];
	expect(varietyAggregate(games).ganks).toEqual({
		games: 1,
		per100: 200,
		p10: 2,
		p50: 2,
		p90: 2,
	});
	// Who scores the gank kills, by lane: red's ADC (9) in bot, blue's jungler (2) in top.
	const none = { top: 0, jungle: 0, mid: 0, bot: 0, support: 0 };
	expect(playsAggregate(games).killers.gank).toEqual({
		"lane-top": { ...none, jungle: 1 },
		"lane-mid": none,
		"lane-bot": { ...none, bot: 1 },
	});
	// And who assists them, by the killer's role: red's jungler (7) with his
	// ADC in bot, blue's top (1) with his jungler in top.
	expect(playsAggregate(games).assistSets.gank).toEqual({
		"lane-top": sets({ jungle: { top: 1 } }),
		"lane-mid": sets(),
		"lane-bot": sets({ bot: { jungle: 1 } }),
	});
});

test("K70: a roam kill has the mid in a side lane, or the support out of the bot lane, before 14:00", () => {
	const games = [
		withKills([
			// Red's mid (8) assists in the bot lane, red's support (10) kills in the top lane.
			[400, 4, 9, [8], ...botLane, 0],
			[450, 1, 10, [], ...topLane, 0],
			// The mid in his own lane and the support in the bot lane: no roam.
			[500, 3, 8, [], ...midLane, 0],
			[550, 4, 10, [], ...botLane, 0],
			// At 14:00 sharp: no roam.
			[840, 1, 8, [], ...topLane, 0],
		]),
		game(),
	];
	expect(varietyAggregate(games).roams).toEqual({
		games: 2,
		per100: 100,
		p10: 0,
		p50: 0,
		p90: 2,
	});
});

test("K69: invade kills are in the victim's own jungle before 14:00; deaths at level 1 are counted apart", () => {
	const level1 = Array.from({ length: 10 }, (_, index) =>
		index === 4 ? [200] : [1],
	);
	const games = [
		withKills(
			[
				// Blue's support dies at level 1 at 1:20, in blue's jungle: an invade.
				[80, 5, 7, [], ...blueJungleBot, 0],
				// Red's top dies in blue's jungle: he was the invader, not invaded.
				[300, 6, 2, [], ...blueJungleBot, 0],
				// Red's mid dies in red's jungle: an invade.
				[400, 8, 1, [], ...redJungleTop, 0],
				// At 14:00 sharp: no longer an invade.
				[840, 9, 1, [], ...redJungleTop, 0],
			],
			{ levels: level1 },
		),
		game(),
		game(),
		game(),
	];
	const { invades } = varietyAggregate(games);
	expect(invades.kills).toEqual({
		games: 4,
		per100: 50,
		p10: 0,
		p50: 0,
		p90: 2,
	});
	expect(invades.level1).toEqual({ deaths: 1, gamesWith: 1, bp: 2500 });
});

test("K68: a dive kill is a defender killed by his own standing turret; a diver death took turret damage at the other team's", () => {
	// Blue's outer bot (10504, 1029) and outer mid (5846, 6396) turrets, red's outer mid (8955, 8510).
	const games = [
		withKills(
			[
				// Blue's ADC dies under his outer bot turret: a dive kill.
				[400, 4, 9, [7], 10504, 1300, 0],
				// Red's jungler dies under blue's outer bot turret, hit by it: a diver death.
				[402, 7, 4, [], 10600, 1200, 1],
				// Blue's mid dies under his outer mid turret at 14:00 sharp: a late dive kill.
				[840, 3, 8, [], 5846, 6600, 0],
				// Red's mid dies under his outer mid turret after it fell: no dive.
				[1000, 8, 3, [], 8955, 8700, 0],
			],
			{ turrets: [[900, 200, "mid", 1]] },
		),
		game(),
	];
	const { dives } = varietyAggregate(games);
	expect(dives.kills).toEqual({
		games: 2,
		per100: 100,
		p10: 0,
		p50: 0,
		p90: 2,
	});
	expect(dives.killsBefore14).toEqual({
		games: 2,
		per100: 50,
		p10: 0,
		p50: 0,
		p90: 1,
	});
	expect(dives.diverDeaths.per100).toBe(50);
	expect(dives.successBp).toBe(6667);
});

test("K67: grubs taken per game, all by one team, split, or none", () => {
	const games = [
		game({
			grubs: [
				[500, 100],
				[510, 100],
				[520, 100],
			],
		}),
		game({
			grubs: [
				[500, 100],
				[520, 200],
			],
		}),
		game({ grubs: [[600, 200]] }),
		game(),
	];
	expect(varietyAggregate(games).grubs).toEqual({
		games: 4,
		takenPer100: 150,
		sweepBp: 5000,
		splitBp: 2500,
		noneBp: 2500,
	});
});

test("K66: plates per game and per 100 games in 5-minute spans", () => {
	const games = [
		game({
			plates: [
				["top", 100, 200],
				// 5:00 sharp opens the second span.
				["mid", 200, 300],
				["bot", 100, 899],
			],
		}),
		game({ plates: [["top", 100, 2200]] }),
	];
	const { plates } = varietyAggregate(games);
	expect(plates.perGame).toEqual({
		games: 2,
		per100: 200,
		p10: 1,
		p50: 1,
		p90: 3,
	});
	expect(plates.spans).toEqual([
		{ from: 0, plates100: 50 },
		{ from: 5, plates100: 50 },
		{ from: 10, plates100: 50 },
		{ from: 15, plates100: 0 },
		{ from: 20, plates100: 0 },
		{ from: 25, plates100: 0 },
		{ from: 30, plates100: 0 },
		{ from: 35, plates100: 50 },
	]);
});

test("fight killers and assistants: who scores and assists the kills of moments with two or more deaths from 14:00", () => {
	const games = [
		withKills(
			[
				// A fight before 14:00 does not count.
				[300, 1, 7, [], ...topLane, 0],
				[305, 6, 2, [], ...topLane, 0],
				// A fight at 15:00: red's jungler (7) opens on blue's ADC (4, level 18),
				// red's mid (8) and ADC (9) kill, blue's top (1) trades back.
				[895, 4, 7, [], ...midLane, 0],
				[900, 1, 8, [7], ...midLane, 0],
				[905, 2, 9, [10, 8], ...midLane, 0],
				[910, 8, 1, [], ...midLane, 0],
				// An execution in the same fight: no killer, and its assistants do not count.
				[915, 3, 0, [6], ...midLane, 0],
				// A lone pick does not count either.
				[1200, 4, 7, [], ...botLane, 0],
			],
			{
				// Blue's ADC is level 18: he stays dead long after the fight.
				levels: levelled.map((ups, index) =>
					index === 3 ? Array.from({ length: 17 }, () => 1) : ups,
				),
			},
		),
	];
	expect(playsAggregate(games).killers.fight).toEqual({
		top: 1,
		jungle: 1,
		mid: 1,
		bot: 1,
		support: 0,
	});
	// Who assisted together, by the killer's role, only in kills where all four
	// teammates could assist (up, or dead at most 10 s): blue's top (1) kills
	// with his ADC dead 15 s, so his kill is out. The execution does not count.
	expect(playsAggregate(games).assistSets.fight).toEqual(
		sets({
			jungle: { none: 1 },
			mid: { jungle: 1 },
			bot: { "mid+support": 1 },
		}),
	);
});
