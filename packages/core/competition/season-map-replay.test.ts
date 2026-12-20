import { beforeAll, expect, test, vi } from "vitest";
import { viewMatch } from "../draft/match-view";
import { SIM_VERSION } from "../version";
import type { RunningSeason } from "./handlers";
import { accepted, client, season, teams, window } from "./season.fixtures";
import { playSeasonSeries } from "./season-series";

// #1776: opening an AI series shows each of its maps, and each map used to
// play the whole series again. It is played once per opening and its maps
// are read from there; only the last series opened is kept. The tests count
// the replays, never time.

const replays = vi.hoisted(() => ({
	count: 0,
	failNext: false,
	sim: undefined as number | undefined,
}));
vi.mock(import("./season-series"), async (importOriginal) => {
	const original = await importOriginal();
	return {
		...original,
		playSeasonSeries(...args) {
			replays.count += 1;
			if (!replays.failNext) return original.playSeasonSeries(...args);
			replays.failNext = false;
			return { ok: false, error: { code: "invalid-format", params: {} } };
		},
	};
});
// An update of the simulation while the season stays open.
vi.mock(import("../version"), async (importOriginal) => {
	const original = await importOriginal();
	return {
		...original,
		get SIM_VERSION() {
			// Another version than the one this build plays with.
			return (replays.sim ??
				original.SIM_VERSION) as typeof original.SIM_VERSION;
		},
	};
});

type Core = ReturnType<typeof client>;

const stage = (
	id: string,
	entrants: typeof teams,
	play: { rounds: number; bestOf: number },
) => ({
	id,
	window,
	entrants: { kind: "fixed", teams: entrants.map(({ id }) => id) },
	play: { type: "roundRobin", size: 2, ...play },
});

/** One AI Bo5 to count its replays, and two short series to swap. */
const seasonPlan = {
	...season,
	competitions: [
		{
			...season.competitions[0],
			stages: [
				stage("bo5", teams.slice(0, 2), { rounds: 1, bestOf: 5 }),
				stage("bo1", teams.slice(2, 4), { rounds: 2, bestOf: 1 }),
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

let core: Core;
let bo5: string;
let shorts: string[];

beforeAll(() => {
	core = client();
	accepted(core.send("season.create", seasonPlan));
	for (let day = nextDay(core); day !== null; day = nextDay(core))
		accepted(core.send("season.playDay", { day }));
	const records = [...runningSeason(core).records.values()];
	const byStage = (id: string) =>
		records.filter(({ stage }) => stage === id).map((record) => record.id);
	[bo5 = ""] = byStage("bo5");
	shorts = byStage("bo1");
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
	const record = runningSeason(core).records.get(bo5);
	if (!record) throw new Error("no series");
	expect(record.games.length).toBeGreaterThanOrEqual(3);

	replays.count = 0;
	const maps = open(core, bo5);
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
});

test("only the last series opened is kept", () => {
	const [first = "", second = ""] = shorts;
	open(core, second);
	const before = replays.count;
	const counts = [first, first, second, first].map((series) => {
		open(core, series);
		return replays.count - before;
	});
	expect(counts).toEqual([1, 1, 2, 3]);
});

test("a kept series from another simulation version is still replay-unavailable", () => {
	const [series = ""] = shorts;
	open(core, series);
	const before = replays.count;
	replays.sim = SIM_VERSION + 1;
	try {
		expect(core.query("season.matchView", { series, game: 1 })).toMatchObject({
			ok: false,
			error: { code: "replay-unavailable" },
		});
	} finally {
		replays.sim = undefined;
	}
	expect(replays.count).toBe(before);
});

test("a replay that fails is not kept", () => {
	const [, series = ""] = shorts;
	open(core, shorts[0] ?? "");
	const before = replays.count;
	replays.failNext = true;
	expect(core.query("season.matchView", { series, game: 1 })).toMatchObject({
		ok: false,
		error: { code: "invalid-format" },
	});
	expect(core.query("season.matchView", { series, game: 1 })).toMatchObject({
		ok: true,
	});
	expect(replays.count - before).toBe(2);
});
