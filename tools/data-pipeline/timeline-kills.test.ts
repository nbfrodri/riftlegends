import { expect, test } from "vitest";
import { killerWeights, laneKills, specialKills } from "./timeline-kills.ts";
import { emptyPlayers } from "./timeline-players.ts";
import type { GameDigest, Kill } from "./timelines.ts";

/** A kill off the lanes at `second`: what these counts read has no place. */
const kill = (
	second: number,
	victim: number,
	killer: number,
	assists: number[] = [],
): Kill => [second, victim, killer, assists, 7000, 7000, 0];

const game = (kills: Kill[]): GameDigest => ({
	end: 2000,
	winner: 100,
	deaths: kills.map(([second, victim]) => [second, victim]),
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

// Participants 1-5 are blue's top, jungle, mid, bot and support; 6-10 red's.
test("a shutdown is the kill of a player with three kills or more since his last death, as the simulation pays it (K25)", () => {
	const spree = (count: number, from: number) =>
		Array.from({ length: count }, (_, i) => kill(from + i, 7, 3));
	const { shutdowns } = specialKills([
		// Two kills: no shutdown. Three: one, and none for his next death.
		game([...spree(2, 100), kill(200, 3, 8)]),
		game([...spree(3, 100), kill(200, 3, 8), kill(300, 3, 8)]),
		// An execution pays nobody, but it ends the streak.
		game([...spree(3, 100), kill(200, 3, 0), kill(300, 3, 8)]),
	]);
	expect(shutdowns).toEqual({
		games: 3,
		per100: 33,
		p10: 0,
		p50: 0,
		p90: 1,
		withBp: 3333,
	});
});

test("an unassisted kill of a top or a mid counts whoever its victim is (K24)", () => {
	const { unassisted } = specialKills([
		game([
			kill(100, 6, 1),
			kill(200, 9, 3),
			// With help, by a jungler or an execution: none.
			kill(300, 6, 1, [2]),
			kill(400, 6, 2),
			kill(500, 6, 0),
		]),
	]);
	expect(unassisted).toEqual({ games: 1, per100: 200, p10: 2, p50: 2, p90: 2 });
});

test("a lane kill is a laner killed from 2:00 to 14:00 by the laners of his lane alone", () => {
	expect(
		laneKills([
			game([
				kill(120, 6, 1),
				kill(300, 8, 3),
				kill(310, 9, 4, [5]),
				kill(320, 10, 5),
				// Too early, too late, by a visitor or with one, and an execution.
				kill(119, 6, 1),
				kill(840, 6, 1),
				kill(400, 6, 3),
				kill(410, 8, 3, [2]),
				kill(420, 7, 1),
				kill(430, 6, 0),
			]),
		]),
	).toEqual([1, 1, 2]);
});

const none = Array<number>(8).fill(1000);
const equal = { top: 1000, jungle: 1000, mid: 1000, bot: 1000, support: 1000 };

/** Games whose killers are drawn by each role's weight and that of their kills so far. */
function drawnGames(
	count: number,
	weights: readonly number[],
	byRole: readonly number[],
) {
	let seed = 1;
	const next = (below: number) => {
		seed = (seed * 48_271) % 2_147_483_647;
		return seed % below;
	};
	return Array.from({ length: count }, () => {
		const kills = new Map<number, number>();
		return game(
			Array.from({ length: 80 }, (_, i) => {
				const team = [1, 2, 3, 4, 5].map((pid) => pid + 5 * (i % 2));
				const own = team.map(
					(pid, role) =>
						(byRole[role] ?? 0) *
						(weights[Math.min(kills.get(pid) ?? 0, 7)] ?? 0),
				);
				let left = next(own.reduce((a, b) => a + b, 0));
				const index = own.findIndex((weight) => {
					left -= weight;
					return left < 0;
				});
				const killer = team[index] ?? 0;
				kills.set(killer, (kills.get(killer) ?? 0) + 1);
				return kill(100 + i, killer > 5 ? 1 : 6, killer);
			}),
		);
	});
}

test.each([
	["the same for all", none, [1, 1, 1, 1, 1]],
	["roles that differ", none, [2, 3, 4, 5, 1]],
	[
		"more with each kill",
		[1000, 1200, 1400, 1600, 1800, 2000, 2200, 2400],
		[2, 3, 4, 5, 1],
	],
])(
	"the killer weights are the ones that drew the games: %s",
	(_, weights, byRole) => {
		const games = drawnGames(1000, weights, byRole);
		const got = killerWeights(games);
		expect(got.kills).toHaveLength(8);
		expect(got.kills[0]).toBe(1000);
		for (const [i, weight] of weights.entries())
			expect(Math.abs((got.kills[i] ?? 0) / weight - 1)).toBeLessThan(0.08);
		// What a role takes is his weight and the kills it has already brought him:
		// its factor over its share of the kills gives back the weight alone.
		const all = games.flatMap(({ kills }) => kills);
		const share = (["top", "jungle", "mid", "bot", "support"] as const).map(
			(role, i) =>
				got.roles[role] * all.filter(([, , pid]) => (pid - 1) % 5 === i).length,
		);
		const total = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
		for (const [i, weight] of byRole.entries())
			expect(
				Math.abs((share[i] ?? 0) / total(share) - weight / total(byRole)),
			).toBeLessThan(0.01);
	},
);

test("a role that takes every kill is his role's share, not the kills he has, and an execution counts for none", () => {
	const mids = game(Array.from({ length: 9 }, (_, i) => kill(100 + i, 6, 3)));
	const executed = game([kill(100, 6, 0), ...mids.kills]);
	expect(killerWeights([mids])).toEqual({ kills: none, roles: equal });
	expect(killerWeights([executed])).toEqual({ kills: none, roles: equal });
});
