import { encodeFact } from "@rift-legends/contracts";
import fc from "fast-check";
import { expect, test, vi } from "vitest";
import { packagedDraftContent, packagedMatchContent } from "../content";
import { summarizeGames, summarizeSeries } from "../draft/summary";
import { QueryRejection } from "../server/dispatcher";
import { lazy } from "../test/lazy";
import { SIM_VERSION } from "../version";
import { accepted, client, season, teams, window } from "./season.fixtures";
import { gamesOf, seriesMatch, seriesSummary } from "./season-records";
import { playSeasonSeries, type SeasonFixture } from "./season-series";

// Plan 13, decision P3 (#726): an AI series leaves only its compact facts and
// its timeline is played again, only with the versions it was played with.

// `season.matchView` plays a whole series again to show one of its games. In
// one pass of D3 each series is played once and kept for its other games;
// the next pass plays it again, so both passes stay independent (#852).
const replays = vi.hoisted(() => ({
	kept: undefined as Map<string, unknown> | undefined,
}));
vi.mock(import("./season-series"), async (importOriginal) => {
	const original = await importOriginal();
	return {
		...original,
		playSeasonSeries(...args) {
			const { kept } = replays;
			if (!kept) return original.playSeasonSeries(...args);
			// One pass reads one season, so one content: the rest tells the series.
			const key = JSON.stringify(args.slice(1));
			const played = (kept.get(key) ??
				original.playSeasonSeries(...args)) as ReturnType<
				typeof original.playSeasonSeries
			>;
			kept.set(key, played);
			return played;
		},
	};
});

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

test("D1: the summary of an AI series' compact facts is that of the whole series", () => {
	fc.assert(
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

test("D3: with the same versions an AI series replays to the same timeline, byte for byte", () => {
	const { core, facts, records } = playedSeason();
	const emitted = (type: string) =>
		facts
			.filter((fact) => fact.type === type)
			.map(({ position: _, ...fact }) => encodeFact(fact));
	const games = records.flatMap((record) =>
		record.games.map((_, index) => ({ series: record.id, game: index + 1 })),
	);
	const pass = () => {
		replays.kept = new Map();
		try {
			return games.map((params) => core.query("season.matchView", params));
		} finally {
			replays.kept = undefined;
		}
	};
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
