import { draftFacts, encodeFact } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { expect, test } from "vitest";
import { packagedDraftContent, packagedMatchContent } from "../content";
import { summarizeGames, summarizeSeries } from "../draft/summary";
import { QueryRejection } from "../server/dispatcher";
import { lazy } from "../test/lazy";
import { SIM_VERSION } from "../version";
import { pickRecords } from "./pick-records";
import { gamesOf } from "./recorded-games";
import { accepted, client, season, teams, window } from "./season.fixtures";
import { seriesMatch, seriesSummary } from "./season-records";
import {
	playSeasonSeries,
	type SeasonFixture,
	simulateSeasonSeries,
} from "./season-series";
import { teamProfile } from "./team-profile";

// Plan 13, decision P3 (#726): an AI series leaves only its compact facts and
// its timeline is played again, only with the versions it was played with.

type Core = ReturnType<typeof client>;
type Fact = Record<string, unknown> & { type: string };

const loaded = { content: packagedDraftContent, match: packagedMatchContent };

const bo3 = {
	...season,
	competitions: [
		{
			...season.competitions[0],
			stages: [
				{
					id: "split",
					window,
					entrants: { kind: "fixed", teams: teams.map(({ id }) => id) },
					play: { type: "roundRobin", size: 4, rounds: 1, bestOf: 3 },
				},
			],
		},
	],
};

function playAll(core: Core) {
	const facts: Fact[] = [];
	const day = () => {
		const result = core.query("season.overview", {});
		if (!result.ok || !("view" in result)) throw new Error("overview");
		return (result.view as { day: number | null }).day;
	};
	for (let next = day(); next !== null; next = day())
		facts.push(
			...(accepted(core.send("season.playDay", { day: next })).facts as Fact[]),
		);
	return facts;
}

// One season for D1, D3 and D4: it is the same every time and they only read
// it (#852).
const playedSeason = lazy(() => {
	const core = client();
	accepted(core.send("season.create", bo3));
	const facts = playAll(core);
	const state = core.state();
	const records = [...(state.season?.records.values() ?? [])];
	expect(records.length).toBeGreaterThan(1);
	return { core, facts, state, records };
});

const fixtureOf = (bestOf: 1 | 3 | 5): SeasonFixture => ({
	id: "split-0",
	teams: ["forge", "shoal"],
	round: 0,
	bestOf,
	priority: "forge",
});

test("D1: the summary of an AI series' compact facts is that of the whole series", async () => {
	await fc.assert(
		fc.property(
			fc.integer({ min: 0, max: 0xffffffff }),
			fc.constantFrom<1 | 3 | 5>(1, 3, 5),
			(seed, bestOf) => {
				const played = playSeasonSeries(
					loaded,
					fixtureOf(bestOf),
					seed,
					"hard",
					"regular",
				);
				if (!played.ok) throw new Error(JSON.stringify(played.error));
				expect(
					played.facts.filter(({ type }) => type === "match.event"),
				).toEqual([]);
				expect(summarizeGames(gamesOf(played.facts))).toEqual(
					summarizeSeries(played.state.matches),
				);
			},
		),
		{ numRuns: 6 },
	);
});

test("a series simulated for its result is the one played whole, without its maps (#1751)", () => {
	for (const [seed, bestOf] of [
		[1, 1],
		[2, 3],
		[3, 5],
	] as const) {
		const series = [
			loaded,
			fixtureOf(bestOf),
			seed,
			"hard",
			"regular",
		] as const;
		const whole = playSeasonSeries(...series);
		const simulated = simulateSeasonSeries(...series);
		if (!whole.ok || !simulated.ok) throw new Error("series");
		const { state, ...result } = whole;
		expect(state.maps.every((map) => map.length > 1)).toBe(true);
		expect(simulated).toEqual(result);
	}
});

test("D1: a season day emits no timeline of the AI series, and their summary is the whole series'", () => {
	const { facts, state, records } = playedSeason();
	expect(facts.filter(({ type }) => type === "match.event")).toEqual([]);
	const ended = facts.filter(({ type }) => type === "match.ended");
	expect(ended.length).toBeGreaterThan(records.length);
	expect(facts.filter(({ type }) => type === "match.started")).toHaveLength(
		ended.length,
	);
	for (const record of records) {
		const whole = playSeasonSeries(
			loaded,
			record.fixture,
			record.seed,
			record.fearless,
			record.seriesStage,
		);
		if (!whole.ok) throw new Error("replay");
		expect(seriesSummary(state, { series: record.id })).toEqual(
			summarizeSeries(whole.state.matches),
		);
	}
});

test("a record keeps of each line only what its readers use, and a row saved with the whole line reads the same (#1332)", () => {
	const { facts, state, records } = playedSeason();
	for (const { lines } of records.flatMap(({ games }) => games))
		for (const line of lines)
			expect(Object.keys(line).sort()).toEqual([
				"assists",
				"champion",
				"damage",
				"deaths",
				"gold",
				"kills",
				"participation",
				"player",
				"rating",
				"team",
			]);
	// The rows of before: every game with its `match.ended` lines as they are.
	const ended = facts.filter(({ type }) => type === "match.ended");
	let next = 0;
	const whole = records.map((record) => ({
		...record,
		games: record.games.map((game) => ({
			...game,
			lines: ended[next++]?.players as typeof game.lines,
		})),
	}));
	expect(next).toBe(ended.length);
	const season = state.season;
	if (!season) throw new Error("season");
	const before = {
		...state,
		season: {
			...season,
			records: new Map(whole.map((record) => [record.id, record])),
		},
	};
	for (const { id } of teams)
		expect(teamProfile(state, { team: id })).toEqual(
			teamProfile(before, { team: id }),
		);
	for (const { id: series } of records) {
		expect(seriesSummary(state, { series })).toEqual(
			seriesSummary(before, { series }),
		);
		expect(seriesMatch(state, { series, game: 1 })).toEqual(
			seriesMatch(before, { series, game: 1 }),
		);
		expect(pickRecords(state, { series })).toEqual(
			pickRecords(before, { series }),
		);
	}
});

test("an AI series leaves out what its AI read and thought, which no one reads again (#1750)", () => {
	const { facts, records } = playedSeason();
	const types = new Set(facts.map(({ type }) => type));
	expect(types).not.toContain("ai.decided");
	expect(types).not.toContain("ai.sideDecided");
	const started = facts.filter(({ type }) => type === "series.started");
	expect(started).toHaveLength(records.length);
	for (const { position: _, ...fact } of started) {
		expect(fact).not.toHaveProperty("pool");
		expect(draftFacts.schema.safeParse(fact).success).toBe(true);
	}
	// What it decided stays: its sides, bans, picks and roles.
	for (const type of [
		"side.chosen",
		"game.started",
		"draft.banned",
		"draft.picked",
		"draft.rolesAssigned",
	])
		expect(types).toContain(type);
});

test("D3: with the same versions an AI series replays to the same timeline, byte for byte", () => {
	const { core, facts, records } = playedSeason();
	const emitted = (type: string) =>
		facts
			.filter((fact) => fact.type === type)
			.map(({ position: _, ...fact }) => encodeFact(fact));
	const games = records.flatMap((record) =>
		record.games.map((_, index) => ({ series: record.id, game: index + 1 })),
	);
	// The core keeps only the last series it played again (#1776). With two
	// series or more, the first of the second pass replaces the last of the
	// first, so the second pass plays every series again.
	expect(new Set(records.map(({ id }) => id)).size).toBeGreaterThan(1);
	const pass = () =>
		games.map((params) => core.query("season.matchView", params));
	const firsts = pass();
	// Every game shows the same bytes when asked again.
	expect(pass().map((again) => encodeFact(again))).toEqual(
		firsts.map((first) => encodeFact(first)),
	);
	const replayed: Fact[] = [];
	for (const first of firsts) {
		if (!first.ok || !("view" in first)) throw new Error("matchView");
		const view = first.view as { facts: Fact[]; snapshots: unknown[] };
		expect(view.facts.some(({ type }) => type === "match.event")).toBe(true);
		expect(view.snapshots.length).toBeGreaterThan(0);
		replayed.push(...view.facts);
	}
	// The replay's compact facts are the ones the day emitted.
	for (const type of ["match.started", "match.ended"])
		expect(
			replayed
				.filter((fact) => fact.type === type)
				.map((fact) => encodeFact(fact)),
		).toEqual(emitted(type));
});

test("D4: with another sim or content version an AI series' timeline is unavailable, its summary is not", () => {
	const { state, records } = playedSeason();
	const [before, after] = records as [
		(typeof records)[number],
		(typeof records)[number],
	];
	const season = state.season;
	if (!season) throw new Error("season");
	const { versions } = before;
	expect(versions).toEqual({
		sim: SIM_VERSION,
		content: season.content.version,
	});
	for (const old of [
		{ ...versions, sim: versions.sim - 1 },
		{ ...versions, content: versions.content + 1 },
	]) {
		// `before` was played before an update; `after`, with the app's versions.
		const updated = {
			...state,
			season: {
				...season,
				records: new Map(season.records).set(before.id, {
					...before,
					versions: old,
				}),
			},
		};
		expect(seriesMatch(updated, { series: before.id, game: 1 })).toEqual(
			new QueryRejection({
				code: "replay-unavailable",
				params: { series: before.id },
			}),
		);
		expect(seriesSummary(updated, { series: before.id })).toEqual(
			seriesSummary(state, { series: before.id }),
		);
		expect(seriesMatch(updated, { series: after.id, game: 1 })).toEqual(
			seriesMatch(state, { series: after.id, game: 1 }),
		);
	}
});
