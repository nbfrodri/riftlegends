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
interface Series {
	readonly competition: string;
	readonly stage: string;
	readonly day: number;
}
const stageOf = ({ competition, stage }: Series) => `${competition}/${stage}`;
/** The days of the series of each `key`. */
function daysBy(series: readonly Series[], key: (own: Series) => string) {
	const days = new Map<string, number[]>();
	for (const own of series)
		days.set(key(own), [...(days.get(key(own)) ?? []), own.day]);
	return days;
}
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
		const played = daysBy([...end.records.values()], stageOf);
		const last = shownIn(end);
		expect(last).toHaveLength(end.graph.nodes.size);
		for (const { key, status, days: shown } of last) {
			expect([key, status]).toEqual([key, "finished"]);
			const own = played.get(key) ?? [];
			expect([key, ...shown]).toEqual([key, ...ends(own)]);
		}
		// So the last of them is the day a career that is over is on.
		expect(ends(last.flatMap(({ days: shown }) => shown))[1]).toBe(
			lastDayOf({ season: end }),
		);
		// Until then, those of the calendar the player sees, in the weeks of the format
		// or, after a tiebreaker, in the 14 days they can run past them.
		const weeks = new Map(
			[...end.graph.nodes.values()].map(({ ref, stage }) => [
				`${ref.competition}/${ref.stage}`,
				stageDays(stage.window, end.year),
			]),
		);
		for (const season of days) {
			const planned = daysBy(projectSchedule(season), stageOf);
			for (const { key, days: shown } of shownIn(season)) {
				const own = planned.get(key) ?? [];
				expect([key, ...shown]).toEqual([key, ...ends(own)]);
				const { startDay = 0, endDay = 0 } = weeks.get(key) ?? {};
				expect(shown[0]).toBeGreaterThanOrEqual(startDay);
				expect(shown[1]).toBeLessThan(endDay + 14);
			}
		}
	},
);

it("the history tells the first series of each competition to come", {
	timeout: 120_000,
}, () => {
	const [season] = quickYear(42) as [RunningSeason];
	const planned = daysBy(
		projectSchedule(season),
		({ competition }) => competition,
	);
	const told = inPlay(season).map(({ tournament, startDay }) => [
		tournament,
		startDay,
	]);
	expect(told).toHaveLength(9);
	for (const [id = "", startDay] of told)
		expect([id, startDay]).toEqual([id, ends(planned.get(`${id}`) ?? [])[0]]);
});
