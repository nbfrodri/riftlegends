import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import { expect, test } from "vitest";
import { emptyDigest } from "./digest.fixtures.ts";
import { goldWeights } from "./timeline-gold-weight.ts";
import type { GameDigest, Team, TimelineGame } from "./timelines.ts";

/** What falls in a game: blue or red takes it. */
type Fall = (second: number, team: Team) => Partial<GameDigest>;

/** Of ten takes, how many go to the side ahead: when it is the better team and when it is not. */
type Share = readonly [better: number, worse: number];
const even: Share = [5, 5];

/**
 * 80 games, each its own series: the strong team always beats the weak one
 * and is 5 % ahead in three of every four. In each, one thing falls at
 * `second`, to the side ahead as often as `share` says.
 */
function season(second: number, fall: Fall, share: Share) {
	const games: TimelineGame[] = [];
	const listed: unknown[] = [];
	for (const better of [1, -1])
		for (const lead of [1, -1]) {
			const tens = lead === better ? 3 : 1;
			const n = 10 * tens;
			const ahead = tens * share[lead === better ? 0 : 1];
			const won = lead === 1 ? ahead : n - ahead;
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
	// Odds of 4 to 1 with the better team ahead and level with the worse one:
	// half of that is the team's, and ln 2 over 5 points, the gold's.
	const { fight: slopes } = measure(season(700, fight, [8, 5]));
	expect(slopes.until15).toEqual({ takes: 80, slope: 1386 });
});

test("each span has its own weight, and from 15:00 it is that of all the rest", () => {
	const { fight: slopes } = measure(
		season(899, fight, [8, 5]),
		season(900, fight, [9, 8]),
		season(1200, fight, [9, 9]),
	);
	expect(slopes.until15).toEqual({ takes: 80, slope: 1386 });
	// (ln 9 + ln 4) / 2 over 5 points; the late ones alone, ln 9.
	expect(slopes.until20).toEqual({ takes: 80, slope: 3584 });
	expect(slopes.from15.takes).toBe(160);
	expect(slopes.from15.slope).toBeGreaterThan(3584);
	expect(slopes.from15.slope).toBeLessThan(4394);
});

test("nothing before 5:00 counts: there is no gold to read yet", () => {
	const takes = (second: number) =>
		measure(season(second, fight, even)).fight.until15.takes;
	expect([takes(299), takes(300)]).toEqual([0, 80]);
});

test("plates and towers are sieges; dragons, grubs and barons, objectives; the rest is neither", () => {
	const takesOf = (fall: Fall) => {
		const found = measure(season(960, fall, even));
		return [found.fight, found.siege, found.objective].map(
			({ until20 }) => until20.takes,
		);
	};
	expect(takesOf(fight)).toEqual([80, 0, 0]);
	for (const siege of [plate, objective("tower")])
		expect(takesOf(siege)).toEqual([0, 80, 0]);
	for (const taken of [objective("dragon"), objective("baron"), grub])
		expect(takesOf(taken)).toEqual([0, 0, 80]);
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
	const { games, listed } = season(960, plate, even);
	const snapshot = { games: listed.slice(1) } as unknown as RealSnapshot;
	const found = goldWeights(games, [snapshot]);
	expect(found.matched).toBe(79);
	expect(found.siege.until20.takes).toBe(79);
});
