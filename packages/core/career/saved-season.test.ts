import { ROLES } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import type { SeasonSession } from "../competition/handlers";
import { type Core, core, season } from "../competition/season-human.fixtures";
import { expectStrictEqual } from "../test/strict-equal";
import {
	type CareerSeason,
	readSeason,
	type SeriesRow,
	saveSeason,
} from "./saved-season";
import { writeState } from "./state-json";

// Plan 13, P5 (#727): the season a career keeps is saved as one JSON state
// plus one row per series record, and read back the same with the career's
// own content. A save writes only the records that are new since the last.

// Every sample plays the same season, so the same AI series come up again and
// again; simulating them was most of the time (#843). An AI series is a pure
// function of its arguments, so each one is simulated once and its result is
// reused: the states saved, read and compared are the same.
vi.mock(import("../competition/season-series"), async (importOriginal) => {
	const original = await importOriginal();
	const played = new Map<
		string,
		ReturnType<typeof original.simulateSeasonSeries>
	>();
	// The content sets are compared by identity, the rest by value.
	const ids = new WeakMap<object, number>();
	let sets = 0;
	const id = (set: object) => {
		if (!ids.has(set)) ids.set(set, sets++);
		return ids.get(set);
	};
	return {
		...original,
		simulateSeasonSeries(...args) {
			const [{ content, match, season }, ...rest] = args;
			const key = JSON.stringify([id(content), id(match), season, ...rest]);
			const result = played.get(key) ?? original.simulateSeasonSeries(...args);
			played.set(key, result);
			return result;
		},
	};
});

type Step = { batch: number | null; simulate: boolean; turns: number };

/** One command of the user's draft, as the screens would send it. */
function draftTurn(game: Core) {
	const view = game.query("draft.view", {}) as {
		turn: { team: string; action: string; options?: string[] } | null;
		phase: string;
		blue: { team: string; picks: string[] };
		red: { team: string; picks: string[] };
		availability: { champion: string; status: string }[];
	};
	const { turn } = view;
	if (view.phase === "result") return game.send("match.play", {});
	if (turn?.team !== "forge") return game.send("draft.ai", {});
	if (turn.action === "side")
		return game.send("side.choose", {
			team: "forge",
			choice: turn.options?.[0],
		});
	if (turn.action === "ban")
		return game.send("draft.ban", { team: "forge", champion: null });
	if (turn.action === "pick") {
		const free = view.availability.find(({ status }) => status === "free");
		return game.send("draft.pick", { team: "forge", champion: free?.champion });
	}
	const mine = view.blue.team === "forge" ? view.blue : view.red;
	const roles = Object.fromEntries(
		ROLES.map((role, index) => [role, mine.picks[index]]),
	);
	return game.send("draft.roles", { team: "forge", roles });
}

/** Moves the season one command on; false once it is over. */
function advance(game: Core, { batch, simulate, turns }: Step) {
	const { season: running, human } = game.state();
	if (human && human.state.phase !== "over") {
		for (
			let n = 0;
			n < turns && game.state().human?.state.phase !== "over";
			n++
		)
			draftTurn(game);
		return true;
	}
	if (running?.pending) {
		const series = running.pending;
		if (simulate) game.send("season.simulateSeries", { series });
		else game.send("season.playSeries", { series });
		return true;
	}
	const { day } = game.query("season.overview", {}) as { day: number | null };
	if (day === null) return false;
	game.send("season.playDay", { day, ...(batch && { maxSeries: batch }) });
	return true;
}

const step = fc.record({
	batch: fc.option(fc.integer({ min: 1, max: 2 })),
	simulate: fc.boolean(),
	// Commands of the user's draft in one step, so a walk can end the season.
	turns: fc.integer({ min: 1, max: 40 }),
});

const { humanTeam: _, ...aiOnly } = season;

/** What the career keeps of a season session. */
const kept = ({ loadContent: _, browse: __, ...rest }: SeasonSession) => rest;

/** The content sets of the user's series, called, so states can be compared. */
const comparable = (state: CareerSeason) =>
	state.human
		? {
				...state,
				human: {
					...state.human,
					state: {
						...state.human.state,
						library: Object.fromEntries(
							Object.entries(state.human.state.library).map(([set, load]) => [
								set,
								load?.(),
							]),
						),
					},
				},
			}
		: state;

/** Saves after every command, as the career will, and keeps the rows. */
function saver() {
	const rows = new Map<string, string>();
	let previous: CareerSeason | undefined;
	let state = "";
	return {
		save(current: CareerSeason) {
			const saved = saveSeason(current, previous);
			for (const { id, record } of saved.series) rows.set(id, record);
			state = saved.state;
			previous = current;
			return saved;
		},
		read(content: Parameters<typeof readSeason>[1]) {
			const series: SeriesRow[] = [...rows].map(([id, record]) => ({
				id,
				record,
			}));
			return readSeason({ state, series }, content);
		},
	};
}

function expectReadBack(current: CareerSeason, read: CareerSeason) {
	expectStrictEqual(comparable(read), comparable(current));
}

/**
 * Day 0 up to the user's series, which opens it (#1035), and that series
 * played by the coaches: the season has records.
 */
function playUntilRecorded(game: Core) {
	const pending = game
		.send("season.playDay", { day: 0 })
		.find(({ type }) => type === "competition.seriesPending");
	if (pending) game.send("season.simulateSeries", { series: pending.series });
}

type Walk = [human: boolean, steps: Step[]];

const walk = fc.tuple(
	fc.boolean(),
	fc.array(step, { maxLength: 40, size: "max" }),
);

/**
 * Plays a walk, saving after every command, and reads every state back from
 * the disk at once: the game changes some of its state in place, so a state
 * cannot be kept to compare later. Returns the first error, if any.
 */
function playWalk([human, steps]: Walk) {
	const game = core();
	const disk = saver();
	// Without the user, a day plays two AI series and can stop between them.
	game.send("season.create", human ? season : aiOnly);
	disk.save(kept(game.state()));
	for (const [index, next] of steps.entries()) {
		try {
			if (!advance(game, next)) return;
			const current = kept(game.state());
			disk.save(current);
			const content = current.season?.content;
			if (!content) throw new Error("no season");
			expectReadBack(current, disk.read(content));
		} catch (error) {
			return { index, error };
		}
	}
}

// The walks are played and read back when the file loads, like the
// calibration samples, not inside the test: under load they took over the 5 s
// of a test (#1423). The walks are random on every run.
const walks = (
	await fc.sample(walk, {
		numRuns: 8,
	})
).map((sample) => ({ sample, failure: playWalk(sample) }));

describe("saved season", () => {
	it("reuses unchanged stage and series JSON without changing the saved bytes", () => {
		const game = core();
		game.send("season.create", season);
		const step = { batch: null, simulate: false, turns: 100 };
		while (game.state().human?.state.phase !== "over") {
			if (!advance(game, step)) throw new Error("no human series");
		}
		const { season: running, human } = game.state();
		if (!running || !human) throw new Error("no season");
		const reads = vi.fn(Reflect.ownKeys);
		const stages = new Map(
			[...running.stages].map(
				([key, stage]) =>
					[key, new Proxy<typeof stage>(stage, { ownKeys: reads })] as const,
			),
		);
		const current = {
			season: { ...running, stages },
			human: {
				...human,
				state: new Proxy<typeof human.state>(human.state, { ownKeys: reads }),
			},
		};
		const first = saveSeason(current);
		expect(reads).toHaveBeenCalled();
		reads.mockClear();
		const next = {
			...current,
			season: { ...current.season, stages: new Map(stages) },
		};
		expect(saveSeason(next, current).state).toBe(first.state);
		expect(reads).not.toHaveBeenCalled();
		expect(JSON.parse(first.state)).toEqual(
			JSON.parse(
				writeState({
					season: {
						...running,
						content: null,
						records: [...running.records.keys()],
					},
					human: {
						...human,
						state: {
							...human.state,
							content: null,
							match: null,
							library: null,
						},
					},
				}),
			),
		);
	});

	it("P5: reads back every state of a season played in any order", () => {
		expect(walks).toHaveLength(8);
		for (const { sample, failure } of walks) {
			if (!failure) continue;
			const { index, error } = failure;
			const where = `walk ${JSON.stringify(sample)}, step ${index}`;
			throw new Error(`${where}: ${String(error)}`, { cause: error });
		}
	});

	it("P5: reads back a state with no season", () => {
		const current = kept(core().state());
		const saved = saveSeason(current);
		expect(saved.series).toEqual([]);
		const read = readSeason(saved, {} as never);
		expect(read).toStrictEqual(current);
	});

	it("P5: reads back a finished season with the career's own content copy", () => {
		const game = core();
		game.send("season.create", season);
		const disk = saver();
		while (advance(game, { batch: null, simulate: true, turns: 1 }))
			disk.save(kept(game.state()));
		const current = kept(game.state());
		expect(game.query("season.overview", {})).toMatchObject({ day: null });
		const running = current.season;
		if (!running) throw new Error("no season");
		const copy = structuredClone(running.content);
		const read = disk.read(copy);
		expect(read.season?.content).toBe(copy);
		expect({ ...read.season, content: null }).toStrictEqual({
			...running,
			content: null,
		});
	});

	it("reads the user's series with the career's content, not the packaged one", () => {
		const game = core();
		game.send("season.create", season);
		const disk = saver();
		while (!game.state().human)
			advance(game, { batch: null, simulate: false, turns: 1 });
		for (let n = 0; n < 5; n++)
			advance(game, { batch: null, simulate: false, turns: 1 });
		const current = kept(game.state());
		disk.save(current);
		const running = current.season;
		if (!running) throw new Error("no season");
		const copy = structuredClone(running.content);
		const human = disk.read(copy).human?.state;
		expect(human?.content).toBe(copy.content);
		expect(human?.match).toBe(copy.match);
		expect(human?.library.fictional?.()).toStrictEqual({
			content: copy.content,
			match: copy.match,
		});
	});

	it("writes a series record once, when it is played", () => {
		const game = core();
		game.send("season.create", season);
		const first = saveSeason(kept(game.state()));
		expect(first.series).toEqual([]);
		const before = kept(game.state());
		playUntilRecorded(game);
		const after = kept(game.state());
		const played = [...(after.season?.records.keys() ?? [])];
		expect(played.length).toBeGreaterThan(0);
		expect(saveSeason(after, before).series.map(({ id }) => id)).toEqual(
			played,
		);
		// Nothing new since the last save: no record is written again.
		expect(saveSeason(after, after).series).toEqual([]);
		// The state itself names the records but does not hold them.
		const [id] = played;
		const record = after.season?.records.get(id ?? "");
		expect(saveSeason(after, before).state).not.toContain(
			JSON.stringify(record?.games),
		);
	});

	it("does not read a state whose series records are missing", () => {
		const game = core();
		game.send("season.create", season);
		playUntilRecorded(game);
		const current = kept(game.state());
		const saved = saveSeason(current);
		const content = current.season?.content;
		if (!content) throw new Error("no season");
		expect(() =>
			readSeason({ state: saved.state, series: [] }, content),
		).toThrow(/series record/);
	});
});
