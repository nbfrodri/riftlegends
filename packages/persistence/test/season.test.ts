import { join } from "node:path";
import {
	CONTRACT_VERSION,
	competitionCommands,
	parseCommand,
} from "@rift-legends/contracts";
import {
	CONTENT_VERSION,
	openSession,
	packagedDraftContent,
	packagedMatchContent,
	readSeason,
	type SeasonSession,
	type Session,
	saveSeason,
	seasonDispatcher,
	seasonStateWith,
} from "@rift-legends/core";
import { describe, expect, it } from "vitest";
import { draftTurn } from "../../core/career/career.fixtures";
import { season } from "../../core/competition/season-human.fixtures";
import {
	type CareerStore,
	createCareer,
	openCareer,
	persistCommand,
	recordOf,
	type Snapshot,
} from "../index";
import {
	fullDiskError,
	meta,
	peek,
	snapshotTo,
	storedFacts,
	tempDir,
} from "./toy";

// Plan 13, P5 (#727) with a real SQLite file: a season saved command by
// command reads back the same state from the file, with one row per series.

const dir = tempDir();
const file = () => join(dir(), "career.sqlite");

const content = {
	content: packagedDraftContent,
	match: packagedMatchContent,
	version: CONTENT_VERSION,
};

const saved: Snapshot<SeasonSession> = (state, previous) => ({
	...saveSeason(state, previous),
	gameDate: String(state.season?.year ?? 0),
});

const command = (
	session: Session<SeasonSession>,
	kind: string,
	payload: object,
) => {
	const parsed = parseCommand(competitionCommands, {
		v: CONTRACT_VERSION,
		sessionId: session.id,
		kind,
		expectedPosition: session.position,
		payload,
	});
	if (!parsed.ok) throw new Error(JSON.stringify(parsed.error));
	return parsed.command;
};

/**
 * Plays a season saved in `path`. When `failsBefore` says so, the save of the
 * next command fails once with a full disk and the command is sent again.
 */
function playSaved(
	body: object,
	{
		path = file(),
		failsBefore = () => false,
	}: {
		path?: string;
		failsBefore?: (state: SeasonSession, kind: string) => boolean;
	} = {},
) {
	const fresh = openSession<SeasonSession>(
		1,
		seasonStateWith(function* () {
			yield content;
		}),
	);
	const created = seasonDispatcher.handle(
		fresh,
		command(fresh, "season.create", body),
	);
	let session = created.session;
	const store: CareerStore = createCareer(path, {
		meta,
		content: "{}",
		record: recordOf(session, saved, fresh.state),
	});
	let full: unknown;
	const failing: CareerStore = {
		...store,
		save: () => {
			full ??= fullDiskError(dir());
			throw full;
		},
	};
	const send = (kind: string, payload: object) => {
		if (failsBefore(session.state, kind)) {
			const failed = persistCommand(
				failing,
				seasonDispatcher.handle,
				session,
				command(session, kind, payload),
				saved,
			);
			expect(failed.response).toEqual({
				ok: false,
				error: { code: "save-failed", params: { reason: "disk-full" } },
			});
			session = failed.session;
		}
		const handled = persistCommand(
			store,
			seasonDispatcher.handle,
			session,
			command(session, kind, payload),
			saved,
		);
		if (!handled.response.ok)
			throw new Error(JSON.stringify(handled.response.error));
		session = handled.session;
	};
	const query = (kind: string, params: object) => {
		const result = seasonDispatcher.query(session, {
			v: CONTRACT_VERSION,
			sessionId: session.id,
			kind,
			params,
		} as Parameters<typeof seasonDispatcher.query>[1]);
		if (!result.ok) throw new Error(JSON.stringify(result.error));
		return result.view as Record<string, unknown>;
	};
	return { store, send, query, state: () => session.state };
}

describe("a season saved in a career file", () => {
	const { humanTeam: _, ...aiOnly } = season;

	// With the user, each day waits for its series, which is simulated; without
	// it, a day of two series stops after the first and keeps its day log.
	it.each([
		["with the user's series simulated", season, false],
		["in batches of one series", aiOnly, true],
	])("P5: reads back the state of every command, %s", (_name, body, logs) => {
		const game = playSaved(body);
		let dayLogs = 0;
		const check = () => {
			const store = openCareer(file());
			const loaded = store.load();
			store.close();
			const read = readSeason(loaded, content);
			expect(saveSeason(read).state).toBe(saveSeason(game.state()).state);
			expect(read.season?.records).toStrictEqual(game.state().season?.records);
			expect(read.dayLog).toStrictEqual(game.state().dayLog);
			if (read.dayLog) dayLogs++;
			return loaded.series.length;
		};
		let rows = 0;
		for (let guard = 0; guard < 100; guard++) {
			const running = game.state().season;
			if (running?.pending)
				game.send("season.simulateSeries", { series: running.pending });
			else if (running && running.outcomes.size < running.graph.nodes.size)
				game.send("season.playDay", {
					day: nextDay(game.state()),
					maxSeries: 1,
				});
			else break;
			rows = check();
		}
		game.store.close();
		expect(rows).toBe(game.state().season?.records.size);
		expect(rows).toBe(6);
		expect(dayLogs > 0).toBe(logs);
	});
});

// #1828 (audit R1): when the save of a later batch of a day fails, the
// session kept is the one on disk, so the retry plays that batch's series
// again and their facts and stats are saved.
describe("a day batch whose save fails", () => {
	// Eight teams play four series a day: a day has three later batches.
	const ids = [
		"forge",
		"shoal",
		"breakwater",
		"sunspoke",
		"nightjar",
		"switchyard",
		"longreach",
		"flintwake",
	];
	const [league] = season.competitions;
	const [split] = league?.stages ?? [];
	if (!league || !split) throw new Error("The fixture has no league");
	const eight = {
		year: season.year,
		seed: season.seed,
		teams: ids.map((id, index) => ({
			id,
			competition: league.id,
			region: "region",
			rank: index + 1,
		})),
		competitions: [
			{
				...league,
				stages: [
					{
						...split,
						entrants: { kind: "fixed", teams: ids },
						play: { ...split.play, size: ids.length },
					},
				],
			},
		],
	};

	// Two days are enough, and keep the test short under load.
	const DAYS = 2;

	/** The first days in batches of one series, its file read back. */
	function played(name: string, fails: boolean) {
		const path = join(dir(), `${name}.sqlite`);
		let failures = 0;
		const game = playSaved(eight, {
			path,
			// The second batch of each day: its log holds the first series.
			failsBefore: (state, kind) => {
				const today = [...(state.dayLog?.log.today.values() ?? [])].flat();
				const second = fails && kind === "season.playDay" && today.length === 1;
				if (second) failures++;
				return second;
			},
		});
		for (let days = 0; days < DAYS; days++) {
			const day = nextDay(game.state());
			do game.send("season.playDay", { day, maxSeries: 1 });
			while (game.state().dayLog);
		}
		game.store.close();
		const store = openCareer(path);
		const reopened = saveSeason(readSeason(store.load(), content)).state;
		store.close();
		return {
			failures,
			state: saveSeason(game.state()).state,
			reopened,
			facts: storedFacts(path),
			projections: projectionTables(path),
		};
	}

	it("R1: the retry saves the same facts and projections as a run without the failure", () => {
		const clean = played("clean", false);
		const retried = played("retried", true);
		expect(retried.failures).toBe(DAYS);
		expect(retried.facts).toEqual(clean.facts);
		expect(retried.projections).toEqual(clean.projections);
		expect(retried.state).toBe(clean.state);
		expect(retried.reopened).toBe(retried.state);
	});
});

/** Every row of every `projections_*` table of a career file, in one order. */
const projectionTables = (path: string) =>
	peek(path, (db) =>
		Object.fromEntries(
			db
				.prepare(
					"SELECT name FROM sqlite_schema WHERE type = 'table' AND name GLOB 'projections_*' ORDER BY name",
				)
				.all()
				.map(({ name }) => {
					const rows = db.prepare(`SELECT * FROM "${String(name)}"`).all();
					return [
						String(name),
						rows.map((row) => JSON.stringify(row)).sort(),
					] as const;
				}),
		),
	);

/** The first day with a series still to play. */
function nextDay(state: SeasonSession) {
	const result = seasonDispatcher.query(
		{ id: 1, position: 0, state },
		{
			v: CONTRACT_VERSION,
			sessionId: 1,
			kind: "season.overview",
			params: {},
		},
	);
	if (!result.ok) throw new Error("overview");
	return (result.view as { day: number }).day;
}

// Plan 28, B3 (#808): a copy of the file is the career as it was, also with
// the user's series half drafted.
describe("a copy of a season's career file", () => {
	it("reads back the same state, with the user's series half drafted", async () => {
		const game = playSaved(season);
		const drafter = {
			query: game.query,
			send: (kind: string, payload: object) => {
				game.send(kind, payload);
				return [];
			},
		};
		for (let guard = 0; guard < 100 && !game.state().human; guard++) {
			const running = game.state().season;
			if (running?.pending)
				game.send("season.playSeries", { series: running.pending });
			else game.send("season.playDay", { day: nextDay(game.state()) });
		}
		for (let turn = 0; turn < 3; turn++) draftTurn(drafter, season.humanTeam);
		expect(game.state().human?.state.phase).toBe("draft");

		const copy = join(dir(), "copy.sqlite");
		await snapshotTo(file(), copy);
		const store = openCareer(copy);
		const loaded = store.load();
		expect(loaded).toEqual(game.store.load());
		store.close();
		const read = readSeason(loaded, content);
		expect(saveSeason(read).state).toBe(saveSeason(game.state()).state);
		game.store.close();
	});
});
