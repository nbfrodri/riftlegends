import { expect, it } from "vitest";
import { inPlay } from "../career/history-titles";
import { lastDayOf } from "../career/season-days";
import { max, min } from "../math/int";
import { stageDays } from "./calendar-windows";
import { quickYear, type RunningSeason } from "./quick-season.fixtures";
import { seasonOverview } from "./season-overview";
import { projectSchedule } from "./season-views";

// The dates of every stage of the real year (#2233), over whole years without
// their games: other results, other tiebreakers.

const shownIn = (season: RunningSeason) =>
	seasonOverview(season).competitions.flatMap(({ id, stages }) =>
		stages.map(({ stage, status, startDay, endDay }) => ({
			key: `${id}/${stage}`,
			status,
			days: [startDay, endDay],
		})),
	);
const ends = (days: readonly number[]) => [
	days.reduce(min, days[0] ?? 0),
	days.reduce(max, 0),
];

it.each([0, 1])(
	"every stage starts and ends with its first and last series (results %i)",
	{ timeout: 120_000 },
	(results) => {
		const days = quickYear(42, results);
		const end = days.at(-1) as RunningSeason;
		const played = Map.groupBy(
			end.records.values(),
			({ competition, stage }) => `${competition}/${stage}`,
		);
		const last = shownIn(end);
		expect(last).toHaveLength(end.graph.nodes.size);
		for (const { key, status, days: shown } of last) {
			expect([key, status]).toEqual([key, "finished"]);
			const own = played.get(key)?.map(({ day }) => day) ?? [];
			expect([key, ...shown]).toEqual([key, ...ends(own)]);
		}
		// So the last of them is the day a career that is over is on.
		expect(ends(last.flatMap(({ days: shown }) => shown))[1]).toBe(
			lastDayOf({ season: end }),
		);
		// Until then, those of the calendar the player sees, in the weeks of the format.
		const weeks = new Map(
			[...end.graph.nodes.values()].map(({ ref, stage }) => [
				`${ref.competition}/${ref.stage}`,
				stageDays(stage.window, end.year),
			]),
		);
		for (const season of days) {
			const planned = Map.groupBy(
				projectSchedule(season),
				({ competition, stage }) => `${competition}/${stage}`,
			);
			for (const { key, days: shown } of shownIn(season)) {
				const own = planned.get(key)?.map(({ day }) => day) ?? [];
				expect([key, ...shown]).toEqual([key, ...ends(own)]);
				const { startDay = 0, endDay = 0 } = weeks.get(key) ?? {};
				expect(shown[0]).toBeGreaterThanOrEqual(startDay);
				expect(shown[1]).toBeLessThan(endDay);
			}
		}
	},
);

it("the history tells the first series of each competition to come", {
	timeout: 120_000,
}, () => {
	const [season] = quickYear(42) as [RunningSeason];
	const planned = Map.groupBy(
		projectSchedule(season),
		({ competition }) => competition,
	);
	const told = inPlay(season).map(({ tournament, startDay }) => [
		tournament,
		startDay,
	]);
	expect(told).toHaveLength(9);
	for (const [id = "", startDay] of told)
		expect([id, startDay]).toEqual([
			id,
			ends(planned.get(`${id}`)?.map(({ day }) => day) ?? [])[0],
		]);
});
