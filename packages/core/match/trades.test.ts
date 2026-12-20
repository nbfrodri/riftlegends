import { expect, it } from "vitest";
import plays from "../content/real/pro-plays.json";
import { ASSIST_WINDOW } from "./contests/fights";
import { CENTRE, fightEvents, nearPro, styled } from "./fixtures/trades";
import type { MatchState } from "./state";

/** The fights at 20:00 of `seeds` games, as the loser's and the winner's deaths. */
function fights(state: MatchState, seeds: number) {
	return fightEvents(state, seeds).map(({ event, losers }) => {
		const lost = event.kills.filter((k) => losers.has(k.victim)).length;
		return { lost, traded: event.kills.length - lost };
	});
}

it("the winner's deaths follow the pro table by the loser's deaths, even fights included (#1396)", () => {
	// `pro-plays.json`, `trades`: the fights from 14:00 by how many the loser
	// lost (rows 1 to 5), counted by the winner's deaths (0 to as many). For
	// the loser losing 1, 2 and 3, the sim's shares are within four standard
	// errors of the pros'.
	const drawn = fights(styled(CENTRE, CENTRE), 12_000);
	for (const lost of [1, 2, 3]) {
		const row = plays.trades[lost - 1] as number[];
		const pro = row.reduce((sum, n) => sum + n, 0);
		const mine = drawn.filter((fight) => fight.lost === lost);
		expect(mine.length, `lost ${lost}`).toBeGreaterThan(300);
		row.forEach((count, traded) => {
			const want = (count * 100) / pro;
			const n = mine.filter((fight) => fight.traded === traded).length;
			const share = (n * 100) / mine.length;
			const variance = (want * (100 - want)) / mine.length;
			expect(
				(share - want) ** 2,
				`lost ${lost}, traded ${traded}: ${share} against ${want}`,
			).toBeLessThanOrEqual(16 * variance);
		});
	}
	// Even fights happen, as with the pros (1–1 in 11.5 % of the one-death fights).
	expect(drawn.some(({ lost, traded }) => lost === traded)).toBe(true);
});

it("aggressive teams trade more, a well positioned winner less: a small tilt over the pro table (#1396)", () => {
	const mean = (state: MatchState) => {
		const drawn = fights(state, 4_000);
		return drawn.reduce((sum, f) => sum + f.traded, 0) / drawn.length;
	};
	const centre = mean(styled(CENTRE, CENTRE));
	expect(mean(styled(CENTRE + 10, CENTRE))).toBeGreaterThan(centre);
	expect(mean(styled(CENTRE, CENTRE + 10))).toBeLessThan(centre);
});

it("the most passive teams against the best positioned winner trade nothing, without a negative chance", () => {
	// Aggression 5 on both sides and positioning 100 put the exchange chance
	// under zero: the tilt stops at zero, so the winner loses nobody (review
	// of #1475).
	const drawn = fights(styled(5, 100), 2_000);
	expect(drawn.length).toBeGreaterThan(100);
	expect(drawn.every(({ traded }) => traded === 0)).toBe(true);
});

it("the seconds between one death and the next follow the pros (#1467)", () => {
	// `pro-plays.json`, `deathGaps`: from 0 to 15 s, in the fights from 14:00.
	const gaps = fightEvents(styled(CENTRE, CENTRE), 6_000).flatMap(({ event }) =>
		event.kills.slice(1).map((kill, index) => {
			const before = event.kills[index]?.fightSecond ?? 0;
			return (kill.fightSecond ?? 0) - before;
		}),
	);
	const pro = plays.deathGaps.reduce((sum, n) => sum + n, 0);
	expect(gaps.length).toBeGreaterThan(2_000);
	plays.deathGaps.forEach((count, gap) => {
		const n = gaps.filter((g) => g === gap).length;
		nearPro(
			(n * 100) / gaps.length,
			(count * 100) / pro,
			gaps.length,
			`gap ${gap}`,
		);
	});
});

it("a fight's kills are in order, and nobody kills or assists after falling (#1467)", () => {
	for (const { event } of fightEvents(styled(CENTRE, CENTRE), 3_000)) {
		const fell = new Map<string, number>();
		let last = 0;
		for (const kill of event.kills) {
			const second = kill.fightSecond ?? 0;
			expect(second).toBeGreaterThanOrEqual(last);
			last = second;
			expect(fell.has(kill.killer)).toBe(false);
			for (const helper of kill.assists) {
				const died = fell.get(helper);
				if (died !== undefined)
					expect(second - died).toBeLessThanOrEqual(ASSIST_WINDOW);
			}
			expect(fell.has(kill.victim)).toBe(false);
			fell.set(kill.victim, second);
		}
	}
});

it("before 14:00 a fight's score follows the pros' skirmishes off the lanes, even ones included (K20)", () => {
	// `pro-plays.json`, `earlyTrades`: the fights of two or more deaths from
	// 2:00 to 14:00 not all in a lane, by the loser's deaths and the winner's.
	const drawn = fights(styled(CENTRE, CENTRE, 10), 12_000);
	expect(drawn.every(({ lost, traded }) => lost + traded >= 2)).toBe(true);
	const pro = plays.earlyTrades.flat().reduce((sum, n) => sum + n, 0);
	plays.earlyTrades.slice(0, 3).forEach((row, index) => {
		row.forEach((count, traded) => {
			const n = drawn.filter(
				(fight) => fight.lost === index + 1 && fight.traded === traded,
			).length;
			nearPro(
				(n * 100) / drawn.length,
				(count * 100) / pro,
				drawn.length,
				`lost ${index + 1}, traded ${traded}`,
			);
		});
	});
});
