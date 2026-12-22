import { ROLES } from "@rift-legends/contracts";
import { expect, test } from "vitest";
import { min } from "../../math/int";
import { type KillTakers, killerWeights } from "./killer-weights";

// #540 and #1927: how much more often who already has kills takes his team's
// next one. The pros' timelines and the simulated games go through the same
// function: its input is who took each kill, by seat (1 to 5 blue, 6 to 10
// red, in the order of `ROLES`; 0, an execution).

const none = Array<number>(8).fill(1000);

/** Games whose killers are drawn by each role's weight and that of their kills so far. */
function drawnGames(
	count: number,
	weights: readonly number[],
	byRole: readonly number[],
): KillTakers[] {
	let seed = 1;
	const next = (below: number) => {
		seed = (seed * 48_271) % 2_147_483_647;
		return seed % below;
	};
	return Array.from({ length: count }, () => {
		const kills = new Map<number, number>();
		return Array.from({ length: 80 }, (_, i) => {
			const team = [1, 2, 3, 4, 5].map((seat) => seat + 5 * (i % 2));
			const own = team.map(
				(seat, role) =>
					(byRole[role] ?? 0) * (weights[min(kills.get(seat) ?? 0, 7)] ?? 0),
			);
			let left = next(own.reduce((a, b) => a + b, 0));
			const killer =
				team[
					own.findIndex((weight) => {
						left -= weight;
						return left < 0;
					})
				] ?? 0;
			kills.set(killer, (kills.get(killer) ?? 0) + 1);
			return killer;
		});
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
])("gives back the weights that drew the games: %s", (_, weights, byRole) => {
	const games = drawnGames(500, weights, byRole);
	const got = killerWeights(games);
	expect(got.kills).toHaveLength(8);
	expect(got.kills[0]).toBe(1000);
	for (const [i, weight] of weights.entries()) {
		expect((got.kills[i] ?? 0) / weight).toBeGreaterThan(0.92);
		expect((got.kills[i] ?? 0) / weight).toBeLessThan(1.08);
	}
	const takers = games.flat();
	for (const [i, role] of ROLES.entries())
		expect(got.shares[role]).toBeCloseTo(
			takers.filter((seat) => (seat - 1) % 5 === i).length / takers.length,
			10,
		);
});

test("without a kill, no role has a share and every count weighs the same", () => {
	const shares = { top: 0, jungle: 0, mid: 0, bot: 0, support: 0 };
	expect(killerWeights([])).toEqual({ kills: none, shares });
	expect(killerWeights([[0]])).toEqual({ kills: none, shares });
});

test("a role that takes every kill is his role's share, not the kills he has, and an execution counts for none", () => {
	const mids = Array<number>(9).fill(3);
	const shares = { top: 0, jungle: 0, mid: 1, bot: 0, support: 0 };
	expect(killerWeights([mids])).toEqual({ kills: none, shares });
	expect(killerWeights([[0, ...mids, 0]])).toEqual({ kills: none, shares });
});
