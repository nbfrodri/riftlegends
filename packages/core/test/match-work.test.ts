import { afterEach, expect, test, vi } from "vitest";
import {
	accepted,
	client,
	playHuman,
	season,
	teams,
	window,
} from "../competition/season.fixtures";
import { playSeasonSeries } from "../competition/season-series";
import { packagedDraftContent, packagedMatchContent } from "../content";
import { aiStep } from "../draft/ai-step";
import type { SeriesState } from "../draft/series";
import { gameOdds, seriesOdds } from "../odds/estimate";

// #1751: a game nobody opens does not capture its map minute by minute, and
// every game is set up once. The tests count that work, never time.

const work = vi.hoisted(() => ({ maps: 0, games: 0 }));
vi.mock(import("../match/snapshot"), async (importOriginal) => {
	const original = await importOriginal();
	return {
		...original,
		trackSnapshots(...args) {
			work.maps += 1;
			return original.trackSnapshots(...args);
		},
	};
});
vi.mock(import("../match/state"), async (importOriginal) => {
	const original = await importOriginal();
	return {
		...original,
		createMatch(...args) {
			work.games += 1;
			return original.createMatch(...args);
		},
	};
});
afterEach(() => {
	work.maps = 0;
	work.games = 0;
});

const league = (humanTeam?: string) => ({
	...season,
	...(humanTeam ? { humanTeam } : {}),
	competitions: [
		{
			...season.competitions[0],
			stages: [
				{
					id: "split",
					window,
					entrants: { kind: "fixed", teams: teams.map(({ id }) => id) },
					play: { type: "roundRobin", size: 4, rounds: 1, bestOf: 1 },
				},
			],
		},
	],
});

function started(humanTeam?: string) {
	const core = client();
	accepted(core.send("season.create", league(humanTeam)));
	const playDay = () => {
		const overview = core.query("season.overview", {});
		if (!("view" in overview)) throw new Error("overview");
		const { day } = overview.view as { day: number };
		return accepted(core.send("season.playDay", { day })).facts;
	};
	return { core, playDay };
}

const ended = (facts: readonly { type: string }[]) =>
	facts.filter(({ type }) => type === "match.ended").length;

/** A Bo1 of two coaches, its draft finished and its game not played. */
function drafted(): SeriesState {
	const played = playSeasonSeries(
		{ content: packagedDraftContent, match: packagedMatchContent },
		{
			id: "x",
			teams: ["forge", "shoal"],
			round: 0,
			bestOf: 1,
			priority: "forge",
		},
		1,
		"off",
		"regular",
	);
	if (!played.ok) throw new Error("series");
	return { ...played.state, phase: "result", wins: [0, 0], outcomes: [] };
}

test("a day of AI series sets each game up once and captures no map", () => {
	const { core, playDay } = started();
	const games = ended(playDay());
	expect(games).toBeGreaterThan(0);
	expect(work).toEqual({ maps: 0, games });

	// Opening one of them captures its map.
	const [series] = core.state().season?.records.keys() ?? [];
	const opened = core.query("season.matchView", { series, game: 1 });
	expect(opened).toMatchObject({ ok: true });
	expect(work).toEqual({ maps: 1, games: games + 1 });
});

test("simulating the user's series captures no map; playing it does", () => {
	for (const [simulate, maps] of [
		[true, 0],
		[false, 1],
	] as const) {
		const { core, playDay } = started("forge");
		while (!core.state().season?.pending) playDay();
		work.maps = 0;
		const series = core.state().season?.pending as string;
		if (simulate) accepted(core.send("season.simulateSeries", { series }));
		else playHuman(core, series);
		expect(work.maps).toBe(maps);
	}
});

test("a win probability captures no map", () => {
	const state = drafted();
	work.maps = 0;
	work.games = 0;
	const [before] = gameOdds(state, "x", "beforeDraft");
	const [after] = gameOdds(state, "x", "afterDraft");
	const [series] = seriesOdds(state, "x");
	expect([before, after, series].map((odds) => odds?.games)).toEqual([1, 1, 1]);
	expect(work).toEqual({ maps: 0, games: 3 });
	// The step that keeps the map still captures it.
	expect(aiStep(state)).toMatchObject({ ok: true });
	expect(work.maps).toBe(1);
});
