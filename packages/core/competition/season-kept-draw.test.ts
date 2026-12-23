import { describe, expect, it } from "vitest";
import { lazy } from "../test/lazy";
import { buildCalendar } from "./calendar";
import type { RunningSeason } from "./handlers";
import { otherSeed, quickDay, quickYear } from "./quick-season.fixtures";
import { closeDay, openDayLog } from "./season-play";
import type { SeasonFixture } from "./season-series";
import { localFixtureId } from "./season-stages";
import { projectSchedule } from "./season-views";
import { stageKey } from "./stage-model";

// Plan 12 §6, #1927: an open stage keeps the draw it announced. A build that
// draws other numbers from the same seed opens careers with a draw made by
// the last one: to the season it is as if its seed had changed.

const SEED = 42;
const key = (competition: string, stage: string) =>
	stageKey({ competition, stage });

const year = lazy(() => quickYear(SEED));

/** The first day `stage` is open with at least one series played, or none. */
function open(stage: string, played: number) {
	const found = year().find((season) => {
		const progress = season.stages.get(stage);
		return progress && !progress.done && progress.played.length >= played;
	});
	if (!found) throw new Error(`${stage} never waits with ${played} played`);
	return found;
}

function playOut(from: RunningSeason) {
	let season = from;
	const facts = [];
	for (let next = quickDay(season); next; next = quickDay(season)) {
		season = next.season;
		facts.push(...next.facts);
	}
	return { season, facts };
}

const teamsOf = (season: RunningSeason, stage: string) =>
	season.stages
		.get(stage)
		?.standings.rows.map(({ team }) => team)
		.sort();

const firstRound = (season: RunningSeason, stage: string) =>
	projectSchedule(season)
		.filter((slot) => stageKey(slot) === stage)
		.filter(({ id }) => /^(U1|swiss-1)-/.test(JSON.parse(id)[2]))
		.map(({ id, teams }) => [id, teams]);

/** The calendar reserves the first round of `stage` for the teams it drew. */
function expectReserved(
	calendar: RunningSeason["calendar"],
	{ stages }: RunningSeason,
	stage: string,
) {
	const reserved = calendar.find(({ ref }) => stageKey(ref) === stage);
	const opening = stages
		.get(stage)
		?.bracket?.matches.filter(({ id }) => id.startsWith("U1-"));
	expect(opening?.length).toBeGreaterThan(0);
	for (const { id, teamA, teamB } of opening ?? [])
		expect(
			reserved?.series.find((slot) => localFixtureId(slot.id) === id)?.teams,
		).toEqual([teamA, teamB]);
}

const drawnStages = [
	["first-stand", "groupA"],
	["first-stand", "groupB"],
	["msi", "bracket"],
	["worlds", "playin"],
	["worlds", "knockout"],
] as const;

describe("a stage whose draw is already announced", { timeout: 60_000 }, () => {
	it.each(
		drawnStages.flatMap(([competition, stage]) =>
			[0, 1].map((played) => [competition, stage, played] as const),
		),
	)(
		"%s %s keeps it with %i series played, whatever the seed draws now",
		(competition, stage, played) => {
			const stageId = key(competition, stage);
			const before = open(stageId, played);
			const { draw } = before.stages.get(stageId) ?? {};
			expect(draw).toBeDefined();
			const { season, facts } = playOut(otherSeed(before, stageId));
			expect(season.outcomes.size).toBe(season.graph.nodes.size);
			expect(season.stages.get(stageId)?.draw).toEqual(draw);
			expect(teamsOf(season, stageId)).toEqual(teamsOf(before, stageId));
			expect(firstRound(season, stageId)).toEqual(firstRound(before, stageId));
			expect(
				facts.filter(
					(fact) =>
						fact.type === "competition.drawn" &&
						stageKey(fact as never) === stageId,
				),
			).toEqual([]);
		},
	);

	it.each(drawnStages)(
		"%s %s keeps its teams in a calendar made again for tiebreakers",
		(competition, stage) => {
			const stageId = key(competition, stage);
			const season = otherSeed(open(stageId, 0), stageId);
			const { year: at, seed, outcomes, stages, graph } = season;
			const calendar = buildCalendar(graph, {
				year: at,
				seed,
				outcomes,
				stages,
			});
			if (!calendar.ok) throw new Error(JSON.stringify(calendar.error));
			expectReserved(calendar.stages, season, stageId);
		},
	);
});

it("a day that finds tiebreakers keeps the draw of another open stage", () => {
	// No real stage finds them while a drawn one is open, so the LCK Cup goes
	// back to the day before its own, with MSI already drawn.
	const cup = key("LCK", "cup-groups");
	const msi = key("msi", "bracket");
	const days = year().map(({ stages }) => stages.get(cup));
	const found = days.findIndex((progress) => progress?.ties.length);
	const [last, first] = [days[found - 1], days[found]];
	if (!last || !first) throw new Error("The LCK Cup has no tiebreakers");
	const drawn = otherSeed(open(msi, 0), msi);
	const season = {
		...drawn,
		stages: new Map(drawn.stages).set(cup, last),
		outcomes: new Map([...drawn.outcomes].filter(([stage]) => stage !== cup)),
	};
	const log = openDayLog(season);
	log.today.set(cup, first.played.slice(last.played.length));
	const today = [...season.playedDays.values()].sort((a, b) => a - b).at(-1);
	const closed = closeDay(season, log, today ?? 0);
	if (!closed.ok) throw new Error(JSON.stringify(closed.error));
	expect(closed.season.stages.get(cup)?.ties).toEqual(first.ties);
	expect(closed.season.calendar).not.toBe(season.calendar);
	expectReserved(closed.season.calendar, drawn, msi);
}, 60_000);

it("an open Worlds Swiss keeps its first round and its teams with another seed", () => {
	const stageId = key("worlds", "swiss");
	for (const played of [0, 1, 9]) {
		const before = open(stageId, played);
		const { season } = playOut(otherSeed(before, stageId));
		expect(season.outcomes.size).toBe(season.graph.nodes.size);
		expect(firstRound(season, stageId)).toEqual(firstRound(before, stageId));
		const teams = teamsOf(season, stageId) ?? [];
		expect(teams).toEqual(teamsOf(before, stageId));
		expect(new Set(teams).size).toBe(16);
	}
}, 60_000);

it("a season with tiebreakers waiting goes on with another seed", () => {
	const before = year().filter((season) =>
		[...season.stages.values()].some(({ done, ties }) => !done && ties.length),
	);
	expect(before.length).toBeGreaterThan(0);
	const season = before[0] as RunningSeason;
	const ties = [...season.stages].flatMap(([stage, progress]) =>
		progress.done ? [] : progress.ties.map((tie) => [stage, tie] as const),
	);
	const end = playOut({ ...season, seed: season.seed + 1 }).season;
	expect(end.outcomes.size).toBe(end.graph.nodes.size);
	for (const [stage, tie] of ties)
		expect(end.stages.get(stage)?.ties).toContainEqual(tie);
}, 60_000);

const waits = ({ tiebreaker }: SeasonFixture) => tiebreaker === true;

/** What a stage settled by draw: places in its tables and its winning group. */
const settled = (season: RunningSeason, stage: string) => {
	const { standings, groups } = season.stages.get(stage) ?? {};
	const places = Object.entries({ all: standings, ...groups }).flatMap(
		([name, table]) =>
			(table?.rows ?? [])
				.filter(({ explanation }) => explanation.criterion === "draw")
				.map(({ team, rank }) => `${name} ${rank} ${team}`),
	);
	const { winner, loser } = groups ?? {};
	return winner && winner.points === loser?.points
		? [...places, `won by ${winner.rows.map(({ team }) => team).sort()}`]
		: places;
};

it.each([1, 2, 3])(
	"a tie settled by draw keeps its order while others play tiebreakers (results %i)",
	(results) => {
		const cases = new Map<string, RunningSeason>();
		for (const season of quickYear(SEED, results))
			for (const [stage, { done, fixtures }] of season.stages)
				if (!done && fixtures.some(waits) && !cases.has(stage))
					if (settled(season, stage).length) cases.set(stage, season);
		expect(cases.size).toBeGreaterThan(0);
		for (const [stage, before] of cases)
			for (const seed of [1, 2, 3, 4, 5, 6]) {
				let season: RunningSeason | undefined = { ...before, seed };
				while (season && !season.stages.get(stage)?.done)
					season = quickDay(season, results)?.season;
				if (!season) throw new Error(`${stage} never ends`);
				expect(settled(season, stage), `${stage}, ${seed}`).toEqual(
					expect.arrayContaining(settled(before, stage)),
				);
			}
	},
	60_000,
);
