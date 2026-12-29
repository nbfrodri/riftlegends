import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import { expect, test } from "vitest";
import { emptyDigest } from "./digest.fixtures.ts";
import { goldWeights } from "./timeline-gold-weight.ts";
import type { GameDigest, Team, TimelineGame } from "./timelines.ts";

/** What falls in a game: blue or red takes it. */
type Fall = (second: number, team: Team) => Partial<GameDigest>;

/**
 * 8,000 games, each its own series: the strong team always beats the weak one
 * and is 5 % ahead in three of every four. In each, one thing falls at
 * `second`, to blue as often as `odds` (of the lead's sign and the better
 * team's) says.
 */
function season(
	second: number,
	fall: Fall,
	odds: (lead: number, better: number) => number,
) {
	const games: TimelineGame[] = [];
	const listed: unknown[] = [];
	for (const better of [1, -1])
		for (const lead of [1, -1]) {
			const n = lead === better ? 3000 : 1000;
			const won = Math.round(n / (1 + Math.exp(-odds(lead, better))));
			for (let i = 0; i < n; i++) {
				const id = `S${better}${lead}${i}_1`;
				games.push({
					id,
					league: "LCK",
					digest: emptyDigest({
						winner: better === 1 ? 100 : 200,
						gold5: Array.from({ length: 6 }, () => [
							50_000 + 2500 * lead,
							50_000 - 2500 * lead,
						]),
						...fall(second, i < won ? 100 : 200),
					}),
				});
				listed.push({
					id,
					teams: [
						{ id: better === 1 ? "strong" : "weak", side: "blue" },
						{ id: better === 1 ? "weak" : "strong", side: "red" },
					],
				});
			}
		}
	return { games, listed };
}
const measure = (...seasons: ReturnType<typeof season>[]) =>
	goldWeights(
		seasons.flatMap(({ games }, part) =>
			games.map((game) => ({ ...game, id: `${part}${game.id}` })),
		),
		[
			{
				games: seasons.flatMap(({ listed }, part) =>
					(listed as { id: string }[]).map((game) => ({
						...game,
						id: `${part}${game.id}`,
					})),
				),
			} as unknown as RealSnapshot,
		],
	);

/** Two players of the other team die together. */
const fight: Fall = (second, team) => {
	const victim = team === 100 ? 6 : 1;
	return {
		kills: [
			[second, victim, 0, [], 0, 0, 0],
			[second + 5, victim + 1, 0, [], 0, 0, 0],
		],
	};
};
const plate: Fall = (second, team) => ({ plates: [["mid", team, second]] });
const objective =
	(kind: "tower" | "dragon" | "baron" | "herald" | "inhibitor"): Fall =>
	(second, team) => ({ objectives: [[second, kind, team]] });
const grub: Fall = (second, team) => ({ grubs: [[second, team]] });

test("how much the odds of a contest grow with each 1 % of gold, net of the better team (#1301)", () => {
	// 1 of log odds for 5 % of gold, 0.2 a point, and 1 for the better team.
	const { fight: slopes } = measure(
		season(700, fight, (lead, better) => lead + better),
	);
	expect(slopes.until15.takes).toBe(8000);
	expect(slopes.until15.slope).toBeGreaterThan(1980);
	expect(slopes.until15.slope).toBeLessThan(2020);
});

test("each span has its own weight, and from 15:00 it is that of all the rest", () => {
	const of = (second: number, weight: number) =>
		season(second, fight, (lead, better) => weight * lead + better);
	const { fight: slopes } = measure(of(899, 0.5), of(900, 1), of(1200, 2));
	expect(Math.round(slopes.until15.slope / 100)).toBe(10);
	expect(Math.round(slopes.until20.slope / 100)).toBe(20);
	expect(slopes.from15.takes).toBe(16_000);
	expect(slopes.from15.slope).toBeGreaterThan(slopes.until20.slope);
});

test("nothing before 5:00 counts: there is no gold to read yet", () => {
	const even = () => 0;
	expect(measure(season(299, fight, even)).fight.until15.takes).toBe(0);
	expect(measure(season(300, fight, even)).fight.until15.takes).toBe(8000);
});

test("plates and towers are sieges; dragons, grubs and barons, objectives; the rest is neither", () => {
	const takesOf = (fall: Fall) => {
		const found = measure(season(960, fall, () => 0));
		return [found.fight, found.siege, found.objective].map(
			({ until20 }) => until20.takes,
		);
	};
	expect(takesOf(fight)).toEqual([8000, 0, 0]);
	for (const siege of [plate, objective("tower")])
		expect(takesOf(siege)).toEqual([0, 8000, 0]);
	for (const taken of [objective("dragon"), objective("baron"), grub])
		expect(takesOf(taken)).toEqual([0, 0, 8000]);
	for (const out of [objective("herald"), objective("inhibitor")])
		expect(takesOf(out)).toEqual([0, 0, 0]);
	// A lone kill and a fight nobody wins.
	expect(
		takesOf((second) => ({ kills: [[second, 6, 1, [], 0, 0, 0]] })),
	).toEqual([0, 0, 0]);
	expect(
		takesOf((second) => ({
			kills: [
				[second, 6, 1, [], 0, 0, 0],
				[second, 1, 6, [], 0, 0, 0],
			],
		})),
	).toEqual([0, 0, 0]);
});

test("a game whose teams the snapshots do not know is left out", () => {
	const { games, listed } = season(960, plate, () => 0);
	const snapshot = { games: listed.slice(1) } as unknown as RealSnapshot;
	const found = goldWeights(games, [snapshot]);
	expect(found.matched).toBe(7999);
	expect(found.siege.until20.takes).toBe(7999);
});
