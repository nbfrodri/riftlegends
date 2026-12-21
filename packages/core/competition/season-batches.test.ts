import { expect, test } from "vitest";
import { saveSeason } from "../career/saved-season";
import { QueryRejection } from "../server/dispatcher";
import { SIM_VERSION } from "../version";
import { accepted, client, season } from "./season.fixtures";
import { playDay } from "./season-day";
import { seriesMatch } from "./season-records";

// A day can be played a few series at a time (#584) so that no single request
// keeps the core busy for long: same facts and same season as the whole day.

const open = () => {
	const core = client();
	accepted(core.send("season.create", season));
	return core;
};

test("a day played in batches gives the facts and the season of the whole day", () => {
	const whole = open();
	const all = accepted(whole.send("season.playDay", { day: 0 })).facts;

	const core = open();
	const first = accepted(core.send("season.playDay", { day: 0, maxSeries: 1 }));
	expect(
		first.facts.some(({ type }) => type === "competition.stageFinished"),
	).toBe(false);
	expect(core.query("season.overview", {})).toMatchObject({ view: { day: 0 } });
	const second = accepted(
		core.send("season.playDay", { day: 0, maxSeries: 1 }),
	);
	expect([...first.facts, ...second.facts]).toEqual(all);
	expect(core.query("competition.schedule", {})).toEqual(
		whole.query("competition.schedule", {}),
	);
	expect(core.query("season.overview", {})).toEqual(
		whole.query("season.overview", {}),
	);
});

test("a batch is idempotent by position and the next day waits for the rest", () => {
	const core = open();
	const start = core.position();
	const first = core.send("season.playDay", { day: 0, maxSeries: 1 });
	expect(core.send("season.playDay", { day: 0, maxSeries: 1 }, start)).toEqual(
		first,
	);
	expect(core.send("season.playDay", { day: 1 })).toMatchObject({ ok: false });
});

/** The state after the first batch of day 0, which leaves its day log. */
const firstBatch = () => {
	const core = open();
	accepted(core.send("season.playDay", { day: 0, maxSeries: 1 }));
	const state = core.state();
	if (!state.dayLog || !state.season) throw new Error("No day log");
	return { state, log: state.dayLog.log, season: state.season };
};

// #1828 (audit R1): if the save of a later batch fails, the session kept is
// the one it got, so the retry plays that batch again.
test("a later batch leaves the session it got as it was", () => {
	const { state } = firstBatch();
	const saved = saveSeason(state).state;
	const records = state.dayLog?.log.records.size;
	const played = playDay(state, { day: 0, maxSeries: 1 });
	expect(played.ok).toBe(true);
	expect(saveSeason(state).state).toBe(saved);
	expect(state.dayLog?.log.records.size).toBe(records);
});

// #1828 (audit R2): a day log saved by an older app keeps that app's versions
// for its series; the series played after the upgrade get the app's own.
test("a day finished after an upgrade replays its new series, not the old ones", () => {
	const { state, log, season } = firstBatch();
	const old = { ...log.versions, sim: SIM_VERSION - 1 };
	const [before] = [...log.records.values()].filter(
		({ id }) => !season.records.has(id),
	);
	if (!before) throw new Error("No series in the first batch");
	const upgraded = {
		...state,
		dayLog: {
			day: 0,
			log: {
				...log,
				versions: old,
				records: new Map(log.records).set(before.id, {
					...before,
					versions: old,
				}),
			},
		},
	};
	const played = playDay(upgraded, { day: 0 });
	if (!played.ok) throw new Error(played.error.code);
	const { records } = played.state.season ?? season;
	const after = [...records.values()].filter(
		({ day, id }) => day === 0 && id !== before.id,
	);
	expect(after.length).toBeGreaterThan(0);
	expect(seriesMatch(played.state, { series: before.id, game: 1 })).toEqual(
		new QueryRejection({
			code: "replay-unavailable",
			params: { series: before.id },
		}),
	);
	for (const { id, versions } of after) {
		expect(versions.sim).toBe(SIM_VERSION);
		expect(
			seriesMatch(played.state, { series: id, game: 1 }),
		).not.toBeInstanceOf(QueryRejection);
	}
});
