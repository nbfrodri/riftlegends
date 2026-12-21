import { type MatchEvent, ROLES, type Side } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import plays from "../../content/real/pro-plays.json";
import towers from "../../content/real/pro-towers.json";
import { max, min } from "../../math";
import { lazy } from "../../test/lazy";
import { MATCH_CONTESTS, playMatch } from "../loop";
import type { MatchState } from "../state";
import { scenario } from "./scenarios";

// The pro rhythm of the fights and the first inhibitors with the baron's
// buff, against `pro-plays.json` (plan 45, #1465, K19): 600 games of the real
// pool, each share within four standard errors of the pros'.

const GAMES = 600;
/** Deaths at most this many seconds apart are one fight (K20). */
const FIGHT_GAP = 15;
/** Where the phases start: 2:00, 14:00 and 25:00. */
const PHASES = [120, 840, 1500] as const;
const BARON_BUFF = 180;
/** Seconds after a won fight, and after a base turret, that the chain looks at (#1848). */
const AFTER_FIGHT = 60;
const CHAINED = 15;

const second = (e: MatchEvent, extra = 0) =>
	(e.minute - 1) * 60 + e.second + extra;

function sideOf(state: MatchState) {
	return new Map(
		(["blue", "red"] as const).flatMap((side) =>
			ROLES.map((role) => [state.context[side].players[role], side] as const),
		),
	);
}

/** The first second of each fight of two or more deaths, and the game's end. */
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
	return { starts, end: last ? second(last) : 0 };
}

/** Each side's first inhibitor taken with the baron's buff: its players up against the rival's. */
function buffedFirstInhibitors(
	state: MatchState,
	events: readonly MatchEvent[],
) {
	const sides = sideOf(state);
	const back = new Map<string, number>();
	const barons: { side: Side; at: number }[] = [];
	const seen = new Set<Side>();
	const leads: number[] = [];
	for (const e of events) {
		const now = second(e);
		if (e.kind === "baron") barons.push({ side: e.side, at: now });
		if (e.kind === "inhibitor" && !seen.has(e.side)) {
			seen.add(e.side);
			const buffed = barons.some(
				(b) => b.side === e.side && now - b.at <= BARON_BUFF,
			);
			if (buffed) {
				const up = { blue: 0, red: 0 };
				for (const [player, side] of sides)
					if ((back.get(player) ?? 0) <= now) up[side]++;
				leads.push(up[e.side] - up[e.side === "blue" ? "red" : "blue"]);
			}
		}
		for (const k of e.kills)
			if (k.respawnAt !== undefined) back.set(k.victim, k.respawnAt);
	}
	return leads;
}

/** Each side's won fights: the second of their last death, more of the rival's than of its own. */
function wonFights(state: MatchState, events: readonly MatchEvent[]) {
	const sides = sideOf(state);
	const fights: { last: number; lost: Record<Side, number> }[] = [];
	const deaths = events
		.flatMap((e) =>
			e.kills.map((k) => ({
				at: second(e, k.fightSecond ?? 0),
				side: sides.get(k.victim) as Side,
			})),
		)
		.sort((a, b) => a.at - b.at);
	for (const { at, side } of deaths) {
		let fight = fights.at(-1);
		if (!fight || at - fight.last > FIGHT_GAP) {
			fight = { last: at, lost: { blue: 0, red: 0 } };
			fights.push(fight);
		}
		fight.last = at;
		fight.lost[side]++;
	}
	return (side: Side) =>
		fights
			.filter(({ lost }) => lost[side] < lost[side === "blue" ? "red" : "blue"])
			.map(({ last }) => last);
}

/** The base turrets, as `baseTurretChain` counts the pros': after a won fight or alone, and followed by an inhibitor of their taker or not. */
function baseTurretChains(state: MatchState, events: readonly MatchEvent[]) {
	const won = wonFights(state, events);
	return (["blue", "red"] as const).flatMap((side) => {
		const own = events.filter((e) => e.side === side);
		const inhibitors = own.filter((e) => e.kind === "inhibitor");
		const fights = won(side);
		return own
			.filter((e) => e.kind === "tower" && e.tier === 3)
			.map((e) => {
				const at = second(e);
				const next = inhibitors.findIndex(
					(i) => second(i) >= at && second(i) <= at + CHAINED,
				);
				// Each inhibitor follows one turret only.
				if (next >= 0) inhibitors.splice(next, 1);
				return {
					part: fights.some((last) => last <= at && at <= last + AFTER_FIGHT)
						? "afterFight"
						: "alone",
					followed: next >= 0,
				} as const;
			});
	});
}

const games = lazy(() =>
	Array.from({ length: GAMES }, (_, seed) => {
		const { state, events } = playMatch(
			scenario(0, seed, "real"),
			MATCH_CONTESTS,
		);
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
			buffed: buffedFirstInhibitors(state, events),
			firsts: [...firsts.values()],
			inhibitors,
			later: inhibitors - firsts.size,
			baseTurrets,
			chains: baseTurretChains(state, events),
		};
	}),
);

/** Mean and variance of a histogram: `counts[n]` games with `n`. */
function histogram(counts: readonly number[]) {
	const games = counts.reduce((all, n) => all + n, 0);
	const mean = counts.reduce((all, n, value) => all + n * value, 0) / games;
	const variance =
		counts.reduce((all, n, value) => all + n * (value - mean) ** 2, 0) / games;
	return { games, mean, variance };
}

/** Mean and variance of the sim's values, one per game. */
function sample(values: readonly number[]) {
	const counts: number[] = [];
	for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
	return histogram(Array.from(counts, (n) => n ?? 0));
}

describe("the pro rhythm of the fights (plan 45)", () => {
	// Before 14:00 it missed with the roams of E6 (1.47 against 1.18 per 10
	// minutes) and holds again since the gank trades of #1535 leave no trade
	// after a gank on a jungler (user, 14-12).
	const names = ["before 14:00", "from 14:00 to 25:00", "from 25:00"];
	plays.fightRate.forEach(([proFights, , proSeconds], phase) => {
		it(`fights of two or more deaths come as often as with the pros, ${names[phase]} (#1465)`, () => {
			const from = PHASES[phase] as number;
			let fights = 0;
			let seconds = 0;
			for (const game of games()) {
				const to = min(PHASES[phase + 1] ?? game.end, game.end);
				seconds += max(0, to - from);
				fights += game.starts.filter((s) => s >= from && s < to).length;
			}
			// Fights per 10 minutes, each count a Poisson one.
			const mine = (fights * 600) / seconds;
			const pro = ((proFights as number) * 600) / (proSeconds as number);
			const variance =
				(fights * 600 * 600) / (seconds * seconds) +
				((proFights as number) * 600 * 600) /
					((proSeconds as number) * (proSeconds as number));
			expect(
				(mine - pro) ** 2,
				`phase ${phase}: ${mine} against ${pro}`,
			).toBeLessThanOrEqual(16 * variance);
		}, 600_000);
	});

	it("a first inhibitor with the baron's buff falls five against five as often as with the pros (K19)", () => {
		const leads = games().flatMap((game) => game.buffed);
		const [more = 0, even = 0, fewer = 0] = plays.firstInhibitors.baron;
		const proTotal = more + even + fewer;
		const pro = even / proTotal;
		const mine = leads.filter((lead) => lead === 0).length / leads.length;
		expect(leads.length).toBeGreaterThan(100);
		const variance =
			(pro * (1 - pro)) / leads.length + (pro * (1 - pro)) / proTotal;
		expect((mine - pro) ** 2, `${mine} against ${pro}`).toBeLessThanOrEqual(
			16 * variance,
		);
	}, 600_000);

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
			const mine = sample(games().map((game) => game[key]));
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
	// Since E18 (#1471) 1.47 a game against 1.76: it held by compensation, with
	// 0.61 a game after the winner's first inhibitor against the pros' 0.45.
	// E18 fixes that stretch; the pros open more lanes before their first
	// inhibitor (1.20 against 1.01): expected to fail until #1848 (user, 20-12).
	it.fails("base turrets per game fall as often as with the pros (#1474)", () => {
		const mine = sample(games().map((game) => game.baseTurrets.length));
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

	it.each(["afterFight", "alone"] as const)(
		"an inhibitor follows a base turret within 15 s as often as with the pros, %s (#1848)",
		(part) => {
			const chains = games().flatMap(({ chains }) =>
				chains.filter((chain) => chain.part === part),
			);
			const [followed = 0, total = 0] = towers.baseTurretChain[part];
			const pro = followed / total;
			const mine =
				chains.filter((chain) => chain.followed).length / chains.length;
			expect(chains.length).toBeGreaterThan(100);
			const variance =
				(pro * (1 - pro)) / chains.length + (pro * (1 - pro)) / total;
			expect((mine - pro) ** 2, `${mine} against ${pro}`).toBeLessThanOrEqual(
				16 * variance,
			);
		},
		600_000,
	);
});
