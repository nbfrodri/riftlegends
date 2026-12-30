import { competitionViews } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { accepted, client, season, teams, window } from "./season.fixtures";

// The days of a stage the player reads (#2233): those of its first and last
// series, not the whole weeks its format keeps for it.

const league = season.competitions[0];
const fixed = (count: number) => ({
	kind: "fixed",
	teams: teams.slice(0, count).map(({ id }) => id),
});
const split = {
	id: "split",
	window,
	entrants: fixed(4),
	play: { type: "roundRobin", size: 4, rounds: 1, bestOf: 1 },
};

const started = (stages: readonly object[], tiebreak = league?.tiebreak) => {
	const core = client();
	accepted(
		core.send("season.create", {
			...season,
			competitions: [{ ...league, tiebreak, stages }],
		}),
	);
	return core;
};

type Core = ReturnType<typeof client>;
const overview = (core: Core) => {
	const result = core.query("season.overview", {});
	if (!result.ok || !("view" in result)) throw new Error("no overview");
	return competitionViews.overview.parse(result.view);
};
const dates = (core: Core) =>
	overview(core).competitions[0]?.stages.map(({ startDay, endDay }) => [
		startDay,
		endDay,
	]);
const play = (core: Core, day: number) =>
	accepted(core.send("season.playDay", { day }));

describe("the days of a stage in the overview", () => {
	it("are those of its first and last series, before and after playing them", () => {
		const core = started([split]);
		// Six series, two a day, in a window of two weeks.
		expect(dates(core)).toEqual([[0, 2]]);
		for (const day of [0, 1, 2]) play(core, day);
		expect(overview(core).day).toBeNull();
		expect(dates(core)).toEqual([[0, 2]]);
	});

	it("start with the first series, though the weeks of the format start before", () => {
		const core = started([
			split,
			{
				...split,
				id: "after",
				window: { ...window, weeks: 3 },
				entrants: { kind: "standing", stage: "split", from: 1, to: 4 },
			},
		]);
		expect(dates(core)).toEqual([
			[0, 2],
			[3, 5],
		]);
	});

	it("end with a tiebreaker as soon as there is one", () => {
		const core = started(
			[
				{
					...split,
					entrants: fixed(2),
					play: { ...split.play, size: 2 },
				},
				{
					id: "final",
					window: { ...window, startWeek: 2 },
					entrants: [
						{ kind: "standing", stage: "split", from: 1, to: 1 },
						{ kind: "fixed", teams: ["breakwater"] },
					],
					play: { type: "singleElim", size: 2, bestOf: [1] },
				},
			],
			["tiebreakerSeries"],
		);
		expect(dates(core)).toEqual([
			[0, 0],
			[14, 14],
		]);
		play(core, 0);
		expect(dates(core)?.[0]).toEqual([0, 1]);
		play(core, 1);
		expect(dates(core)?.[0]).toEqual([0, 1]);
	});
});
