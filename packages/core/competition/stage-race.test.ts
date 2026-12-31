import { describe, expect, it } from "vitest";
import { lazy } from "../test/lazy";
import type { RunningSeason, SeasonSession } from "./handlers";
import { quickYear } from "./quick-season.fixtures";
import { realSeason } from "./season-replay.fixtures";
import { bracketView } from "./season-views";
import { type StageRef, stageKey } from "./stage-model";
import { bracketExits, stageRace } from "./stage-race";

// What each place of a table gives in its own split, and whether a team
// already has it (#2232), over a real league's year with made-up results.

const LEAGUES = ["LCK", "LPL", "LEC", "LCS", "LCP", "CBLOL"] as const;
type League = (typeof LEAGUES)[number];

/** The year of a league alone, without the events its places lead to. */
function leagueYear(league: League, results = 0) {
	const { competitions, teams } = realSeason(7);
	const own = competitions.find(({ id }) => id === league);
	return quickYear(7, results, {
		competitions: [{ ...own, slots: [] }],
		teams: teams.filter(({ competition }) => competition === league),
	});
}
const years = new Map(
	LEAGUES.map((league) => [league, lazy(() => leagueYear(league))]),
);
const yearOf = (league: League) => years.get(league)?.() ?? [];
const last = (league: League) => yearOf(league).at(-1) as RunningSeason;

const ref = (competition: League, stage: string): StageRef => ({
	competition,
	stage,
});

/** The teams of a stage in the order of the table each one is in. */
const tablesOf = (season: RunningSeason, stage: StageRef) => {
	const progress = season.stages.get(stageKey(stage));
	if (!progress) throw new Error(stageKey(stage));
	const { groups, standings } = progress;
	return (groups ? [groups.winner, groups.loser] : [standings]).map(
		({ rows }) => rows.map(({ team }) => team),
	);
};

/** The places of the first table of a stage, over the year already played. */
const places = (competition: League, stage: string, table = 0) => {
	const at = ref(competition, stage);
	const team = tablesOf(last(competition), at)[table]?.[0] ?? "";
	const race = stageRace(last(competition), at, team);
	return race && { to: race.to, places: race.places };
};

describe("the places of a table (#2232)", () => {
	it("gives the playoffs to the first ones", () => {
		expect(places("LEC", "spring")).toEqual({
			to: "spring-playoffs",
			places: [
				{ from: 1, to: 6, reach: "in" },
				{ from: 7, to: 10, reach: "out" },
			],
		});
	});

	it("reads the stage that closes its split, not the next split", () => {
		// The ten go on to Rounds 3 and 4, but only six to the Road to MSI.
		expect(places("LCK", "rounds-1-2")).toEqual({
			to: "road-to-msi",
			places: [
				{ from: 1, to: 6, reach: "in" },
				{ from: 7, to: 10, reach: "out" },
			],
		});
	});

	it("tells the play-in from the playoffs, also behind other series", () => {
		expect(places("LCK", "rounds-3-4")?.places).toEqual([
			{ from: 1, to: 4, reach: "in" },
			{ from: 5, to: 8, reach: "playIn" },
			{ from: 9, to: 10, reach: "out" },
		]);
		expect(places("CBLOL", "cup")?.places).toEqual([
			{ from: 1, to: 4, reach: "in" },
			{ from: 5, to: 8, reach: "playIn" },
		]);
		expect(places("LPL", "split-1-low")?.places).toEqual([
			{ from: 1, to: 2, reach: "playIn" },
			{ from: 3, to: 4, reach: "out" },
		]);
	});

	it("knows a seeding series from one that eliminates", () => {
		// Whoever loses the upper seeding series still plays the playoffs; the
		// lower one only orders two teams that are out.
		expect(places("LCP", "split-3-swiss")?.places).toEqual([
			{ from: 1, to: 4, reach: "in" },
			{ from: 5, to: 8, reach: "out" },
		]);
	});

	it("reads each table of a stage with crossed groups", () => {
		expect(places("LCK", "cup-groups", 0)?.places).toEqual([
			{ from: 1, to: 2, reach: "in" },
			{ from: 3, to: 5, reach: "playIn" },
		]);
		expect(places("LCK", "cup-groups", 1)?.places).toEqual([
			{ from: 1, to: 1, reach: "in" },
			{ from: 2, to: 4, reach: "playIn" },
			{ from: 5, to: 5, reach: "out" },
		]);
	});

	it("says nothing where every place gives the same", () => {
		expect(places("LPL", "split-1-mid")).toBeNull();
		expect(places("LEC", "spring-playoffs")).toBeNull();
	});
});

/** The table stages of a league. */
const tableStages = (league: League) =>
	[...last(league).graph.nodes.values()].filter(({ bracket }) => !bracket);

describe("the verdict of a team (#2232)", () => {
	it.each([
		...LEAGUES.map((league) => [league, 0] as const),
		// A team level on wins with the rest waits for tiebreakers in the Swiss.
		["LCS", 7] as const,
	])(
		"never changes once it is settled, and is the one it ends with: %s, %i",
		(league, results) => {
			const stages = tableStages(league);
			const year = results ? leagueYear(league, results) : yearOf(league);
			const end = year.at(-1) as RunningSeason;
			const settled = new Map<string, { reach: string; day: number }>();
			for (const [day, season] of year.entries())
				for (const { ref: at } of stages) {
					const progress = season.stages.get(stageKey(at));
					const before = year[day - 1]?.stages.get(stageKey(at));
					// Only what a day changed: the rest answers the same.
					if (!progress || progress.played.length === before?.played.length)
						continue;
					for (const team of tablesOf(season, at).flat()) {
						const race = stageRace(season, at, team);
						const key = `${stageKey(at)} ${team}`;
						if (settled.has(key)) expect(race?.settled, key).toBe(true);
						if (!race?.settled || !race.reach) continue;
						const { reach } = race;
						expect(settled.get(key)?.reach ?? reach, key).toBe(reach);
						if (!settled.has(key)) settled.set(key, { reach, day });
					}
				}
			// Every finished table settles them all, and most before its last day.
			let early = 0;
			for (const { ref: at } of stages)
				for (const table of tablesOf(end, at))
					for (const [index, team] of table.entries()) {
						const race = stageRace(end, at, team);
						if (!race) continue;
						const reach = race.places.find(
							({ from, to }) => from <= index + 1 && index < to,
						)?.reach;
						const key = `${stageKey(at)} ${team}`;
						expect(settled.get(key)?.reach, key).toBe(reach);
						const closes = year.findIndex(
							({ stages }) => stages.get(stageKey(at))?.done,
						);
						if ((settled.get(key)?.day ?? closes) < closes) early++;
					}
			expect(early).toBeGreaterThan(0);
		},
	);

	it("says no place before the first series", () => {
		const opening = yearOf("LEC")[0] as RunningSeason;
		const at = ref("LEC", "versus");
		const [table = []] = tablesOf(opening, at);
		const race = stageRace(opening, at, table[0] ?? "");
		expect(race).toMatchObject({ settled: false });
		expect(race?.reach).toBeUndefined();
	});

	it("has none for a team of another stage, or a stage without a table", () => {
		expect(stageRace(last("LEC"), ref("LEC", "spring"), "T1")).toBeNull();
		const opening = yearOf("LPL")[0] as RunningSeason;
		expect(
			stageRace(opening, ref("LPL", "split-2-high"), "Top Esports"),
		).toBeNull();
	});
});

describe("where a series of a bracket leads in its split (#2232)", () => {
	const exits = (competition: League, stage: string) => {
		const node = last(competition).graph.nodes.get(
			stageKey(ref(competition, stage)),
		);
		if (!node) throw new Error(stage);
		return Object.fromEntries(bracketExits(last(competition).graph, node));
	};

	it("names the next stage of the winner and of the loser", () => {
		expect(exits("CBLOL", "cup-playin-1")).toEqual({
			"U1-1": { winner: "cup-playoffs", loser: "cup-last-chance" },
		});
	});

	it("is told with each series of the bracket", () => {
		const state = { season: last("CBLOL") } as SeasonSession;
		const view = bracketView(state, ref("CBLOL", "cup-playin-1"));
		if (!view || !("matches" in view)) throw new Error("no bracket");
		expect(view.matches.map(({ exits }) => exits)).toEqual([
			{ winner: "cup-playoffs", loser: "cup-last-chance" },
		]);
	});

	it("leaves out the next split", () => {
		// The loser starts Split 3 in the lower group, but its Split 2 is over.
		expect(exits("LPL", "split-2-playin-1")).toEqual({
			"U1-1": { winner: "split-2-playoffs" },
		});
		expect(exits("LCK", "road-to-msi")).toEqual({});
	});
});
