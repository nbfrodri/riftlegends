import type { MatchEvent, Side } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { proFights } from "../../content/pro-fights";
import early from "../../content/real/pro-early.json";
import plays from "../../content/real/pro-plays.json";
import { max, min } from "../../math";
import { lazy } from "../../test/lazy";
import { MATCH_CONTESTS, playMatch } from "../loop";
import { histogram, tally } from "./band-math";
import { scenario } from "./scenarios";

// The pro rhythm of the fights and the base, against `pro-plays.json` (plan 45,
// #1465, K19): 600 games of the real pool, each share within four standard
// errors of the pros'.

const GAMES = 600;
/** Deaths at most this many seconds apart are one fight (K20). */
const FIGHT_GAP = 15;
/** Where the phases start: 2:00, 14:00 and 25:00. */
const PHASES = [120, 840, 1500] as const;
/** The spans of the pros' late rate: from 14:00, 22:00 and 28:00 (#2005). */
const LATE_SPANS = [840, 1320, 1680] as const;

const second = (e: MatchEvent, extra = 0) =>
	(e.minute - 1) * 60 + e.second + extra;

/** The second of each death and of the start of each fight of two or more, and the game's end. */
function fightStarts(events: readonly MatchEvent[]) {
	const deaths = events
		.flatMap((e) => e.kills.map((k) => second(e, k.fightSecond ?? 0)))
		.sort((a, b) => a - b);
	const starts: number[] = [];
	let first = -1;
	let size = 0;
	deaths.forEach((at, index) => {
		const before = deaths[index - 1];
		if (before === undefined || at - before > FIGHT_GAP) {
			if (size >= 2) starts.push(first);
			first = at;
			size = 0;
		}
		size++;
	});
	if (size >= 2) starts.push(first);
	const last = events.at(-1);
	return { deaths, starts, end: last ? second(last) : 0 };
}

const games = lazy(() =>
	Array.from({ length: GAMES }, (_, seed) => {
		const { events } = playMatch(scenario(0, seed, "real"), MATCH_CONTESTS);
		const firsts = new Map<Side, number>();
		let inhibitors = 0;
		const baseTurrets = events
			.filter((e) => e.kind === "tower" && e.tier === 3)
			.map((e) => second(e));
		for (const e of events) {
			if (e.kind !== "inhibitor") continue;
			inhibitors++;
			if (!firsts.has(e.side)) firsts.set(e.side, second(e));
		}
		return {
			...fightStarts(events),
			firsts: [...firsts.values()],
			inhibitors,
			later: inhibitors - firsts.size,
			baseTurrets,
		};
	}),
);

/** Fights that start from second `from` to `until`, within four standard errors of the pros' (`fought` in `played` seconds). */
function expectProRate(
	[fought, played]: readonly [number, number],
	from: number,
	until?: number,
) {
	let fights = 0;
	let seconds = 0;
	for (const game of games()) {
		const to = min(until ?? game.end, game.end);
		seconds += max(0, to - from);
		fights += game.starts.filter((s) => s >= from && s < to).length;
	}
	// Fights per 10 minutes, each count a Poisson one.
	const mine = (fights * 600) / seconds;
	const pro = (fought * 600) / played;
	const variance =
		(fights * 600 * 600) / (seconds * seconds) +
		(fought * 600 * 600) / (played * played);
	expect(
		(mine - pro) ** 2,
		`from ${from}: ${mine} against ${pro}`,
	).toBeLessThanOrEqual(16 * variance);
}

describe("the pro rhythm of the fights (plan 45)", () => {
	// Before 14:00 it missed with the roams of E6 (1.47 against 1.18 per 10
	// minutes) and holds again since the gank trades of #1535 leave no trade
	// after a gank on a jungler (user, 14-12).
	const names = ["before 14:00", "from 14:00 to 25:00", "from 25:00"];
	plays.fightRate.forEach(([fought, , played], phase) => {
		it(`fights of two or more deaths come as often as with the pros, ${names[phase]} (#1465)`, () => {
			expectProRate(
				[fought as number, played as number],
				PHASES[phase] as number,
				PHASES[phase + 1],
			);
		}, 600_000);
	});

	// #1301: as many as the pros' by 14:00, but 1.6 a game by 5:00 (pro 1.1)
	// while the ganks, skirmishes and lane kills came alike in every minute.
	it.each([5, 10, 14])(
		"as many deaths as with the pros from 2:00 to %i:00 (#1301)",
		(until) => {
			const pros = Object.values(early.games).reduce((sum, n) => sum + n, 0);
			const pro = early.deaths
				.slice(0, until - 2)
				.reduce((sum, n) => sum + n, 0);
			const mine = games()
				.flatMap((game) => game.deaths)
				.filter((at) => at >= PHASES[0] && at < until * 60).length;
			const variance = mine / GAMES ** 2 + pro / pros ** 2;
			expect(
				(mine / GAMES - pro / pros) ** 2,
				`${mine / GAMES} against ${pro / pros}`,
			).toBeLessThanOrEqual(16 * variance);
		},
		600_000,
	);

	proFights.rate.forEach((rate, span) => {
		const from = LATE_SPANS[span] as number;
		it(`fights of two or more deaths come as often as with the pros in the span from ${from / 60}:00 (#2005)`, () => {
			expectProRate(rate, from, LATE_SPANS[span + 1]);
		}, 600_000);
	});

	it("each team's first inhibitor falls before 25:00 as often as with the pros (K19)", () => {
		const firsts = games().flatMap((game) => game.firsts);
		const { taken } = plays.firstInhibitorMinutes;
		const early = taken.slice(0, 5).reduce((sum, n) => sum + n, 0);
		const total = [
			...plays.firstInhibitors.baron,
			...plays.firstInhibitors.other,
		].reduce((sum, n) => sum + n, 0);
		const pro = early / total;
		const mine = firsts.filter((at) => at < 1500).length / firsts.length;
		expect(firsts.length).toBeGreaterThan(300);
		const variance =
			(pro * (1 - pro)) / firsts.length + (pro * (1 - pro)) / total;
		expect((mine - pro) ** 2, `${mine} against ${pro}`).toBeLessThanOrEqual(
			16 * variance,
		);
	}, 600_000);

	// #1474: with the first inhibitors at the pros' rate (K19), the second
	// and later ones fell twice as often (1.2 per game; pro 0.63).
	it.each([
		["inhibitors", "all"],
		["later", "later"],
	] as const)(
		"%s per game come as often as with the pros (#1474)",
		(key, pro) => {
			const mine = tally(games().map((game) => game[key]));
			const theirs = histogram(plays.inhibitors[pro]);
			const variance =
				mine.variance / mine.games + theirs.variance / theirs.games;
			expect(
				(mine.mean - theirs.mean) ** 2,
				`${mine.mean} against ${theirs.mean}`,
			).toBeLessThanOrEqual(16 * variance);
		},
		600_000,
	);

	// #1474: the base turrets fell earlier and more often than the pros'
	// (2.6 a game, half before 25:00), so the base stood open longer.
	// E18 (#1471) left them at 1.47 a game against 1.76, and E19 (#1848) brings
	// them back.
	it("base turrets per game fall as often as with the pros (#1474)", () => {
		const mine = tally(games().map((game) => game.baseTurrets.length));
		const theirs = histogram(plays.baseTurrets.all);
		const variance =
			mine.variance / mine.games + theirs.variance / theirs.games;
		expect(
			(mine.mean - theirs.mean) ** 2,
			`${mine.mean} against ${theirs.mean}`,
		).toBeLessThanOrEqual(16 * variance);
	}, 600_000);

	it("base turrets fall before 25:00 as often as with the pros (#1474)", () => {
		const seconds = games().flatMap((game) => game.baseTurrets);
		const { all, before25 } = plays.baseTurrets;
		const total = all.reduce((sum, n, turrets) => sum + n * turrets, 0);
		const pro = before25 / total;
		const mine = seconds.filter((at) => at < 1500).length / seconds.length;
		const variance =
			(pro * (1 - pro)) / seconds.length + (pro * (1 - pro)) / total;
		expect((mine - pro) ** 2, `${mine} against ${pro}`).toBeLessThanOrEqual(
			16 * variance,
		);
	}, 600_000);
});
