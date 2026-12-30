import { expect, it } from "vitest";
import { idiv, max, min } from "../math/int";
import { januaryFirst, stageOrder } from "./calendar-windows";
import { quickYear, type RunningSeason } from "./quick-season.fixtures";
import { seriesRound } from "./schedule-rounds";
import { stageKey } from "./stage-model";

// Whole years on the real match days (#2246), with other results, other
// tiebreakers and other weekdays: 2034 starts on a Sunday, the furthest from
// the Thursday of 2026.

/**
 * The most series a team played in one real week of a group stage or a round
 * robin of 2026, from its snapshot. In a bracket it depends on who wins.
 * The LCK played two, but its rounds 3 and 4 have a team of each group resting,
 * so two matchdays and a half a week give some teams three.
 */
const BUSIEST_WEEK: Record<string, number> = {
	LCK: 3,
	LPL: 4,
	LEC: 4,
	LCP: 2,
	LCS: 2,
	CBLOL: 3,
};
/** From Monday to Sunday. */
const weekOf = (day: number, year: number) => idiv(day + januaryFirst(year), 7);

it.each([
	[2026, 0],
	[2026, 1],
	[2027, 2],
	[2028, 3],
	[2034, 4],
])("the year %i fits (results %i)", { timeout: 120_000 }, (year, results) => {
	const end = quickYear(42, results, { year }).at(-1) as RunningSeason;
	const records = [...end.records.values()];
	const stages = new Map<string, typeof records>();
	for (const record of records) {
		const key = stageKey(record);
		stages.set(key, [...(stages.get(key) ?? []), record]);
	}
	expect(stages.size).toBe(end.graph.nodes.size);

	const played = new Map<string, number>();
	const perWeek = new Map<string, number>();
	for (const { teams, day, competition, fixture } of records)
		for (const team of teams) {
			const key = `${team} on ${day}`;
			played.set(key, (played.get(key) ?? 0) + 1);
			if (seriesRound(fixture.id)?.kind !== "matchday") continue;
			const week = `${competition} ${team} ${weekOf(day, year)}`;
			perWeek.set(week, (perWeek.get(week) ?? 0) + 1);
		}
	expect([...played.values()].reduce(max)).toBe(1);
	for (const [key, series] of perWeek)
		expect(series, key).toBeLessThanOrEqual(
			BUSIEST_WEEK[key.split(" ")[0] ?? ""] ?? 0,
		);

	const ends = (key: string) => {
		const days = stages.get(key)?.map(({ day }) => day) ?? [];
		return { first: days.reduce(min), last: days.reduce(max) };
	};
	for (const { key, after } of stageOrder(end.graph))
		for (const before of after)
			expect([key, before, ends(key).first > ends(before).last]).toEqual([
				key,
				before,
				true,
			]);

	for (const [key, own] of stages) {
		const matchdays = new Map<number, number[]>();
		for (const { fixture, day } of own) {
			const round = seriesRound(fixture.id);
			if (round?.kind === "matchday" && round.n)
				matchdays.set(round.n, [...(matchdays.get(round.n) ?? []), day]);
		}
		let last = 0;
		for (const n of [...matchdays.keys()].sort((a, b) => a - b)) {
			const days = matchdays.get(n) ?? [];
			expect([key, n, days.reduce(min) >= last]).toEqual([key, n, true]);
			last = days.reduce(max);
		}
	}
});
