import type { Side } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import plays from "../content/real/pro-plays.json";
import { min } from "../math";
import { SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import type { ContestEvent } from "./contests/contest";
import { ASSIST_WINDOW, FIGHT_CONTEST } from "./contests/fights";
import { matchSetup } from "./fixtures/setup";
import { createMatch, type MatchState, other } from "./state";

/** Both teams with these averages of aggression and positioning, at `minute`. */
function styled(
	aggression: number,
	positioning: number,
	minute = 20,
): MatchState {
	const base = { ...createMatch(matchSetup()), minute };
	const side = (s: Side) => ({
		...base.context[s],
		aggression,
		positioning,
	});
	return {
		...base,
		context: { ...base.context, blue: side("blue"), red: side("red") },
	};
}

/** The fights at `state`'s minute of `seeds` games, with the players of the side that lost. */
function fightEvents(state: MatchState, seeds: number) {
	const players = (s: Side) => new Set(Object.values(state.context[s].players));
	const out: { event: ContestEvent; losers: Set<string> }[] = [];
	for (let seed = 0; seed < seeds; seed++) {
		const game = { ...state, context: { ...state.context, seed } };
		const rng = createRng(
			deriveSeed(seed, SCOPES.match, 1, state.minute, FIGHT_CONTEST.id),
		);
		for (const event of FIGHT_CONTEST.resolve(game, rng, 30))
			out.push({ event, losers: players(other(event.side)) });
	}
	return out;
}

/** The fights at 20:00 of `seeds` games, as the loser's and the winner's deaths. */
function fights(state: MatchState, seeds: number) {
	return fightEvents(state, seeds).map(({ event, losers }) => {
		const lost = event.kills.filter((k) => losers.has(k.victim)).length;
		return { lost, traded: event.kills.length - lost };
	});
}

/** Within four standard errors of the pro share `want` (percent) over `n`. */
function nearPro(share: number, want: number, n: number, label: string) {
	const variance = (want * (100 - want)) / n;
	expect(
		(share - want) ** 2,
		`${label}: ${share} against ${want}`,
	).toBeLessThanOrEqual(16 * variance);
}

/** Style at the centre of the real players: the pro table as it is. */
const CENTRE = 72;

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

it("the winner's deaths come first, between the loser's or last as with the pros (#1467)", () => {
	// `pro-plays.json`, `deathOrder`: of the fights from 14:00 where the winner lost
	// players too, by the loser's deaths (2, 3 and 4 or 5).
	const drawn = fightEvents(styled(CENTRE, CENTRE), 12_000).flatMap(
		({ event, losers }) => {
			const sides = event.kills.map((k) => losers.has(k.victim));
			const lost = sides.filter(Boolean).length;
			const traded = sides.length - lost;
			if (traded === 0 || traded >= lost) return [];
			const order =
				sides.lastIndexOf(false) < sides.indexOf(true)
					? 0
					: sides.lastIndexOf(true) < sides.indexOf(false)
						? 2
						: 1;
			return [{ row: min(lost, 4) - 2, order }];
		},
	);
	plays.deathOrder.forEach((row, index) => {
		const pro = row.reduce((sum, n) => sum + n, 0);
		const mine = drawn.filter((fight) => fight.row === index);
		expect(mine.length, `row ${index}`).toBeGreaterThan(150);
		row.forEach((count, order) => {
			const n = mine.filter((fight) => fight.order === order).length;
			nearPro(
				(n * 100) / mine.length,
				(count * 100) / pro,
				mine.length,
				`row ${index}, order ${order}`,
			);
		});
	});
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
