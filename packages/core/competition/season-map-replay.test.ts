import { expect, test, vi } from "vitest";
import { viewMatch } from "../draft/match-view";
import { lazy } from "../test/lazy";
import type { RunningSeason } from "./handlers";
import { accepted, client, season, teams, window } from "./season.fixtures";
import { playSeasonSeries } from "./season-series";

// #1776: opening an AI series shows each of its maps, and each map used to
// play the whole series again. It is played once per opening and its maps
// are read from there; only the last series opened is kept. The tests count
// the replays; their time limit only stops a hang (slow group, as
// consistency.test.ts).

const replays = vi.hoisted(() => ({ count: 0 }));
vi.mock(import("./season-series"), async (importOriginal) => {
	const original = await importOriginal();
	return {
		...original,
		playSeasonSeries(...args) {
			replays.count += 1;
			return original.playSeasonSeries(...args);
		},
	};
});

type Core = ReturnType<typeof client>;

/** Two AI series of five games between the same two teams. */
const bo5 = {
	...season,
	competitions: [
		{
			...season.competitions[0],
			stages: [
				{
					id: "split",
					window,
					entrants: {
						kind: "fixed",
						teams: teams.slice(0, 2).map(({ id }) => id),
					},
					play: { type: "roundRobin", size: 2, rounds: 2, bestOf: 5 },
				},
			],
		},
	],
};

const view = (core: Core, kind: string, params: object) => {
	const result = core.query(kind, params);
	if (!result.ok || !("view" in result))
		throw new Error(`${kind}: ${JSON.stringify(result)}`);
	return result.view;
};

const nextDay = (core: Core) =>
	(view(core, "season.overview", {}) as { day: number | null }).day;

const runningSeason = (core: Core) => {
	const { season } = core.state() as { season?: RunningSeason };
	if (!season) throw new Error("no season");
	return season;
};

const played = lazy(() => {
	const core = client();
	accepted(core.send("season.create", bo5));
	for (let day = nextDay(core); day !== null; day = nextDay(core))
		accepted(core.send("season.playDay", { day }));
	return { core, series: [...runningSeason(core).records.keys()] };
});

/** Opens a series as its screen does: its summary, then every map it played. */
function open(core: Core, series: string) {
	const summary = view(core, "season.seriesSummary", { series }) as {
		lanes: unknown[];
	};
	return summary.lanes.map((_, i) =>
		view(core, "season.matchView", { series, game: i + 1 }),
	);
}

test("opening an AI Bo5 plays the series once and shows each map as before", () => {
	const { core, series } = played();
	const [id] = series;
	const record =
		id === undefined ? undefined : runningSeason(core).records.get(id);
	if (!id || !record) throw new Error("no series");
	expect(record.games.length).toBeGreaterThanOrEqual(3);

	replays.count = 0;
	const maps = open(core, id);
	expect(replays.count).toBe(1);

	const again = playSeasonSeries(
		runningSeason(core).content,
		record.fixture,
		record.seed,
		record.fearless,
		record.seriesStage,
	);
	if (!again.ok) throw new Error("replay");
	expect(maps.map((map) => JSON.stringify(map))).toEqual(
		record.games.map((_, i) =>
			JSON.stringify(viewMatch(again.state, { game: i + 1 })),
		),
	);
}, 60_000);

test("only the last series opened is kept", () => {
	const { core, series } = played();
	const [first, second] = series;
	if (!first || !second) throw new Error("two series");
	replays.count = 0;
	open(core, second);
	open(core, second);
	expect(replays.count).toBe(1);
	open(core, first);
	expect(replays.count).toBe(2);
}, 60_000);
